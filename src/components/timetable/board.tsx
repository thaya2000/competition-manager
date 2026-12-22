"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { useFormatter, useTimeZone, useTranslations } from "next-intl";
import { AlertTriangle, Ban, CalendarClock, Lock, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { datesBetween, dropStart, hourRange, lanes } from "@/domain/timetableView";
import { setRoundSchedule } from "@/lib/api/planning";
import { deleteRoomBlock, type Timetable, type TimetableRoom, type TimetableRound, type TimetableWarning } from "@/lib/api/timetable";
import { utcToZonedInput, zonedInputToUtc } from "@/lib/judge/window";
import { cn } from "@/lib/utils";
import { BlockDialog, GenerateDialog, PlaceDialog } from "./dialogs";

/** Pixels per minute: an hour-long round is a comfortable touch target. */
const PX = 1.4;
const TRAY = "tray";

const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const minutesOf = (local: string) => Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));

type Placed = { round: TimetableRound; start: number; end: number };

function RoundCard({ round, time, warned, onOpen, style }: {
  round: TimetableRound;
  time?: string;
  warned: boolean;
  onOpen: () => void;
  style?: React.CSSProperties;
}) {
  const t = useTranslations("timetable");
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: round.id, disabled: !round.movable });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      aria-disabled={undefined}
      data-round={round.id}
      onClick={onOpen}
      style={{ ...style, ...(transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : {}) }}
      className={cn(
        "flex min-h-11 touch-manipulation flex-col overflow-hidden rounded-[10px] border bg-card px-2 py-1 text-left text-xs shadow-sm select-none",
        round.movable ? "cursor-grab" : "bg-background text-muted",
        warned ? "border-danger bg-danger-soft" : "border-border [@media(hover:hover)]:hover:border-primary",
        isDragging && "z-30 cursor-grabbing shadow-lg",
      )}
    >
      <span className="flex w-full items-center gap-1 font-semibold">
        {warned && <AlertTriangle className="size-3.5 shrink-0 text-danger" aria-label={t("warnings.title")} />}
        {!round.movable && <Lock className="size-3 shrink-0" aria-label={t("place.locked")} />}
        <span className="truncate">{round.competition} · {round.label}</span>
      </span>
      <span className="w-full truncate text-muted">{round.category} · {t("card.people", { count: round.participants })}</span>
      {time && <span className="nums w-full truncate text-muted">{time}</span>}
    </button>
  );
}

function RoomColumn({ room, range, day, blocks, items, warned, onOpen, onBlock }: {
  room: TimetableRoom;
  range: { start: number; end: number };
  day: string;
  blocks: { id: string; start: number; end: number; note: string | null }[];
  items: Placed[];
  warned: Set<string>;
  onOpen: (r: TimetableRound) => void;
  onBlock: (id: string) => void;
}) {
  const t = useTranslations("timetable");
  const { setNodeRef, isOver } = useDroppable({ id: room.id });
  // A blocked time takes its own column beside any round placed over it, so both stay visible.
  const side = lanes([...blocks, ...items.map((i) => ({ id: i.round.id, start: i.start, end: i.end }))]);
  const column = (id: string) => {
    const at = side.get(id)!;
    return { left: `${(at.lane / at.of) * 100}%`, width: `${100 / at.of}%` };
  };
  return (
    <div className="w-52 shrink-0">
      <div className="mb-2 h-11">
        <p className="truncate text-sm font-semibold">{room.name}</p>
        <p className="truncate text-xs text-muted">{t("capacity", { count: room.capacity })}{room.building ? ` · ${room.building}` : ""}</p>
      </div>
      <div
        ref={setNodeRef}
        data-room={room.id}
        aria-label={room.name}
        role="group"
        className={cn("relative rounded-[12px] border border-border bg-card/60", isOver && "border-primary bg-primary-soft")}
        style={{ height: (range.end - range.start) * PX }}
      >
        {Array.from({ length: (range.end - range.start) / 60 }, (_, i) => (
          <div key={i} aria-hidden className="absolute inset-x-0 border-t border-border/60" style={{ top: i * 60 * PX }} />
        ))}
        {blocks.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => onBlock(b.id)}
            aria-label={t("block.remove", { time: `${clock(b.start)}–${clock(b.end)}`, room: room.name })}
            className="absolute flex items-start gap-1 overflow-hidden bg-[repeating-linear-gradient(45deg,transparent,transparent_6px,var(--border)_6px,var(--border)_12px)] px-2 py-1 text-xs font-medium text-muted"
            style={{ top: (b.start - range.start) * PX, height: (b.end - b.start) * PX, ...column(b.id) }}
          >
            <Ban className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate rounded bg-card px-1">{b.note || t("block.blocked")}</span>
          </button>
        ))}
        {items.map((i) => {
          return (
            <RoundCard
              key={`${day}:${i.round.id}`}
              round={i.round}
              time={`${clock(i.start)}–${clock(i.end % 1440)}`}
              warned={warned.has(i.round.id)}
              onOpen={() => onOpen(i.round)}
              style={{ position: "absolute", top: (i.start - range.start) * PX, height: (i.end - i.start) * PX, ...column(i.round.id) }}
            />
          );
        })}
      </div>
    </div>
  );
}

function Tray({ rounds, warned, onOpen }: { rounds: TimetableRound[]; warned: Set<string>; onOpen: (r: TimetableRound) => void }) {
  const t = useTranslations("timetable.tray");
  const { setNodeRef, isOver } = useDroppable({ id: TRAY });
  return (
    <section aria-labelledby="tray-h">
      <h2 id="tray-h" className="mb-2 text-sm font-semibold">{t("title", { count: rounds.length })}</h2>
      <div ref={setNodeRef} className={cn("flex min-h-20 flex-wrap gap-2 rounded-[12px] border border-dashed border-border p-2", isOver && "border-primary bg-primary-soft")}>
        {rounds.length === 0 && <p className="self-center px-2 text-sm text-muted">{t("empty")}</p>}
        {rounds.map((r) => (
          <RoundCard key={r.id} round={r} warned={warned.has(r.id)} onOpen={() => onOpen(r)} style={{ width: "12rem" }} />
        ))}
      </div>
    </section>
  );
}

function Warnings({ warnings, name }: { warnings: TimetableWarning[]; name: (id?: string) => string }) {
  const t = useTranslations("timetable.warnings");
  if (warnings.length === 0) return <p role="status" className="rounded-[12px] border border-border bg-card px-4 py-3 text-sm text-muted">{t("none")}</p>;
  return (
    <section aria-labelledby="warn-h" className="rounded-[12px] border border-danger/40 bg-danger-soft p-4">
      <h2 id="warn-h" className="mb-2 flex items-center gap-2 text-sm font-semibold text-danger"><AlertTriangle className="size-4" aria-hidden />{t("count", { count: warnings.length })}</h2>
      <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
        {warnings.map((w, i) => (
          <li key={i} className="break-words">{t(w.type, { name: name(w.roundId), other: name(w.otherRoundId), count: w.children ?? 0 })}</li>
        ))}
      </ul>
    </section>
  );
}

function Waiting({ waiting }: { waiting: Timetable["waiting"] }) {
  const t = useTranslations("timetable.waiting");
  const groups = waiting.byCategory.filter((c) => c.children > 0);
  return (
    <Card className="p-4">
      <h2 className="text-sm font-semibold">{t("title")}</h2>
      <p className="mb-3 text-sm text-muted">{t("summary", { minutes: waiting.totalMinutes, count: waiting.childrenWaiting })}</p>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {groups.map((c) => (
          <li key={c.id} className="rounded-[10px] bg-background px-3 py-2 text-sm">
            <p className="truncate font-medium">{c.name}</p>
            <p className="nums text-muted">{t("group", { average: c.averageMinutes, longest: c.longestMinutes })}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function TimetableBoard({ data, queryKey, eventDates }: { data: Timetable; queryKey: string; eventDates: { from: string | null; to: string | null } }) {
  const t = useTranslations("timetable");
  const errors = useTranslations("seating.errors");
  const format = useFormatter();
  const tz = useTimeZone() ?? "Asia/Colombo";
  const client = useQueryClient();
  const [picked, setDay] = useState<string | null>(null);
  const [open, setOpen] = useState<TimetableRound | null>(null);
  const [dialog, setDialog] = useState<"generate" | "block" | null>(null);
  const [blockId, setBlock] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] } }),
  );

  const local = (iso: string) => utcToZonedInput(new Date(iso), tz);
  const from = eventDates.from?.slice(0, 10);
  const used = [
    ...data.rounds.flatMap((r) => (r.startsAt && r.roomId ? [local(r.startsAt).slice(0, 10)] : [])),
    ...data.rooms.flatMap((r) => r.blocks.map((b) => local(b.startsAt).slice(0, 10))),
  ];
  const planned = from ? datesBetween(from, eventDates.to?.slice(0, 10) ?? from) : [];
  const days = [...new Set([...planned, ...used])].sort();
  if (days.length === 0) days.push(utcToZonedInput(new Date(), tz).slice(0, 10));
  const day = picked && days.includes(picked) ? picked : (used.sort()[0] ?? days[0]);

  const placed: (Placed & { roomId: string })[] = data.rounds.flatMap((round) => {
    if (!round.roomId || !round.startsAt) return [];
    const at = local(round.startsAt);
    return at.startsWith(day) ? [{ round, roomId: round.roomId, start: minutesOf(at), end: minutesOf(at) + round.durationMinutes }] : [];
  });
  const blocksOf = (room: TimetableRoom) =>
    room.blocks.flatMap((b) => {
      const s = local(b.startsAt);
      const e = local(b.endsAt);
      if (s.slice(0, 10) > day || e.slice(0, 10) < day) return [];
      return [{ id: b.id, note: b.note, start: s.startsWith(day) ? minutesOf(s) : 0, end: e.startsWith(day) ? minutesOf(e) : 1440 }];
    });
  const range = hourRange([...placed, ...data.rooms.flatMap(blocksOf)]);
  const unscheduled = data.rounds.filter((r) => !r.roomId || !r.startsAt);
  const warned = new Set(data.warnings.flatMap((w) => [w.roundId, ...(w.otherRoundId ? [w.otherRoundId] : [])]));
  const name = (id?: string) => {
    const r = data.rounds.find((x) => x.id === id);
    return r ? `${r.competition} (${r.category}) · ${r.label}` : "";
  };

  /** Shows the move at once; the server's answer (with fresh warnings) follows. */
  async function move(round: TimetableRound, roomId: string | null, at: string | null) {
    const startsAt = at ? zonedInputToUtc(at, tz).toISOString() : null;
    const before = client.getQueryData<Timetable>([queryKey]);
    client.setQueryData<Timetable>([queryKey], (d) => d && { ...d, rounds: d.rounds.map((r) => (r.id === round.id ? { ...r, roomId, startsAt } : r)) });
    try {
      const res = await setRoundSchedule({ roundId: round.id, roomId, scheduledAt: at });
      if (res.ok) return;
      toast.error(errors.has(res.error) ? errors(res.error) : errors("generic"));
    } catch {
      toast.error(errors("generic"));
    }
    client.setQueryData([queryKey], before);
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    const round = data.rounds.find((r) => r.id === active.id);
    const rect = active.rect.current.translated;
    if (!round || !over || !rect) return;
    if (over.id === TRAY) {
      if (round.roomId || round.startsAt) void move(round, null, null);
      return;
    }
    const start = dropStart(range.start, (rect.top - over.rect.top) / PX, round.durationMinutes);
    const at = `${day}T${clock(start)}`;
    if (over.id === round.roomId && round.startsAt && local(round.startsAt) === at) return;
    void move(round, String(over.id), at);
  }

  if (data.rounds.length === 0)
    return <EmptyState icon={<CalendarClock />} title={t("empty.title")} description={t("empty.description")} actions={<Button asChild><Link href="/competition/planning">{t("empty.action")}</Link></Button>} />;
  if (data.rooms.length === 0)
    return <EmptyState icon={<CalendarClock />} title={t("noRooms.title")} description={t("noRooms.description")} actions={<Button asChild><Link href="/setup/rooms">{t("noRooms.action")}</Link></Button>} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("days")} className="mr-auto flex flex-wrap gap-2">
          {days.map((d) => (
            <button key={d} type="button" aria-pressed={d === day} onClick={() => setDay(d)}
              className={cn("press min-h-11 rounded-full border px-4 text-sm font-medium", d === day ? "border-primary bg-primary-soft text-primary" : "border-border bg-card")}>
              {format.dateTime(new Date(`${d}T12:00:00Z`), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
            </button>
          ))}
        </div>
        <Button variant="secondary" className="min-h-11" onClick={() => setDialog("block")}><Ban aria-hidden />{t("block.add")}</Button>
        <Button className="min-h-11" onClick={() => setDialog("generate")}><Sparkles aria-hidden />{t("generate.open")}</Button>
      </div>
      <Warnings warnings={data.warnings} name={name} />
      <p className="text-xs text-muted">{t("dragHint")}</p>
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <Tray rounds={unscheduled} warned={warned} onOpen={setOpen} />
        <div className="overflow-x-auto pb-2">
          <div className="flex w-max gap-3">
            <div aria-hidden className="relative mt-13 w-11 shrink-0 text-xs text-muted" style={{ height: (range.end - range.start) * PX }}>
              {Array.from({ length: (range.end - range.start) / 60 }, (_, i) => (
                <span key={i} className="nums absolute right-0" style={{ top: i * 60 * PX }}>{clock(range.start + i * 60)}</span>
              ))}
            </div>
            {data.rooms.map((room) => (
              <RoomColumn key={room.id} room={room} day={day} range={range} blocks={blocksOf(room)} items={placed.filter((p) => p.roomId === room.id)} warned={warned} onOpen={setOpen} onBlock={setBlock} />
            ))}
          </div>
        </div>
      </DndContext>
      <Waiting waiting={data.waiting} />

      {open && (
        <PlaceDialog
          round={open}
          rooms={data.rooms}
          time={open.startsAt ? local(open.startsAt) : `${day}T${clock(range.start)}`}
          onClose={() => setOpen(null)}
          onSave={(roomId, at) => { setOpen(null); void move(open, roomId, at); }}
        />
      )}
      {dialog === "block" && <BlockDialog rooms={data.rooms} day={day} onClose={() => setDialog(null)} />}
      {dialog === "generate" && <GenerateDialog categories={data.waiting.byCategory} days={planned.length ? planned : [day]} onClose={() => setDialog(null)} />}
      {blockId && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setBlock(null)}
          title={t("block.removeTitle")}
          confirmLabel={t("block.removeConfirm")}
          variant="danger"
          onConfirm={async () => {
            const res = await deleteRoomBlock({ id: blockId });
            if (!res.ok) throw new Error(res.error);
          }}
        />
      )}
    </div>
  );
}
