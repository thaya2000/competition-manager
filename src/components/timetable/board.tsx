"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import * as P from "@radix-ui/react-popover";
import { useFormatter, useLocale, useTimeZone, useTranslations } from "next-intl";
import { AlertTriangle, Ban, CalendarClock, Coffee, CheckCircle2, ChevronDown, ChevronRight, Hourglass, Lock, Sparkles, Timer, Users } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { categoryColour } from "@/components/category-colours";
import { datesBetween, dropStart, hourRange, lanes } from "@/domain/timetableView";
import { setRoundSchedule } from "@/lib/api/planning";
import { deleteRoomBlock, type Timetable, type TimetableRoom, type TimetableRound, type TimetableWarning } from "@/lib/api/timetable";
import { utcToZonedInput, zonedInputToUtc } from "@/lib/judge/window";
import { cn } from "@/lib/utils";
import { BlockDialog, GenerateDialog, PlaceDialog } from "./dialogs";
import { DayPlanDialog } from "@/components/timetable/day-plan";
import { EventTimesDialog } from "./event-times";

/** Pixels per minute: an hour-long round is a comfortable touch target. */
const PX = 1.4;
const TRAY = "tray";

const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const minutesOf = (local: string) => Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));

type Placed = { round: TimetableRound; start: number; end: number };

/** One clash as it affects a round: what is wrong, with whom, and how to fix it. */
export type Problem = { type: TimetableWarning["type"]; other: string; children: number };

export function ProblemList({ problems }: { problems: Problem[] }) {
  const t = useTranslations("timetable.warnings");
  return (
    <ul className="space-y-2">
      {problems.map((x, i) => (
        <li key={i} className="flex items-start gap-2 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
          <span className="min-w-0 break-words">
            <span className="block font-bold">{t(`kind.${x.type}`)}</span>
            {x.other && <span className="block">{t("with", { other: x.other })}{x.type === "childClash" && x.children ? ` (${t("children", { count: x.children })})` : ""}</span>}
            <span className="block text-muted">{t(`fix.${x.type}`)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function CardFace({ round, time, warned, colour }: { round: TimetableRound; time?: string; warned: boolean; colour: string }) {
  const t = useTranslations("timetable");
  return (
    <>
      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: colour }} />
      <span className="flex w-full items-center gap-1 text-[13px] font-bold leading-tight">
        {warned && <AlertTriangle className="size-3.5 shrink-0 text-danger" aria-label={t("warnings.title")} />}
        {!round.movable && <Lock className="size-3 shrink-0 text-muted" aria-label={t("place.locked")} />}
        <span className="truncate">{round.competition}</span>
      </span>
      <span className="w-full truncate text-[11px] font-semibold" style={{ color: `color-mix(in srgb, ${colour} 75%, var(--foreground))` }}>{round.category}{round.label ? ` · ${round.label}` : ""}</span>
      <span className="nums flex w-full items-center gap-1 text-[11px] text-muted">
        <Users className="size-3 shrink-0" aria-hidden />
        <span className="sr-only">{t("card.people", { count: round.participants })}</span>
        <span aria-hidden>{round.participants}</span>
        {time && <span className="truncate">· {time}</span>}
      </span>
    </>
  );
}

const face = (colour: string, warned: boolean) => ({
  style: { background: `color-mix(in srgb, ${colour} 13%, var(--card))`, borderColor: warned ? "var(--danger)" : `color-mix(in srgb, ${colour} 35%, transparent)` },
  className: "relative flex min-h-11 touch-manipulation select-none flex-col justify-center overflow-hidden rounded-[12px] border pl-3.5 pr-2 py-1 text-left shadow-sm",
});

function RoundCard({ round, time, problems, focused, colour, onOpen, style }: {
  round: TimetableRound;
  time?: string;
  problems: Problem[];
  focused: boolean;
  colour: string;
  onOpen: () => void;
  style?: React.CSSProperties;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: round.id, disabled: !round.movable });
  const [hover, setHover] = useState(false);
  const warned = problems.length > 0;
  const look = face(colour, warned);
  return (
    <P.Root open={hover && warned && !isDragging}>
      <P.Anchor asChild>
        <button
          ref={setNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-disabled={undefined}
          data-round={round.id}
          onClick={() => { setHover(false); onOpen(); }}
          onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
          onPointerLeave={() => setHover(false)}
          onFocus={(e) => e.target.matches(":focus-visible") && setHover(true)}
          onBlur={() => setHover(false)}
          title={warned ? undefined : `${round.competition} · ${round.category}${round.label ? ` · ${round.label}` : ""}`}
          style={{ ...style, ...look.style }}
          className={cn(look.className, "transition-shadow [@media(hover:hover)]:hover:shadow-[var(--shadow-md)]", round.movable && "cursor-grab",
            warned && "ring-1 ring-danger", focused && "z-20 ring-[3px] ring-primary shadow-[var(--shadow-lg)]", isDragging && "opacity-30")}
        >
          <CardFace round={round} time={time} warned={warned} colour={colour} />
        </button>
      </P.Anchor>
      <P.Portal>
        <P.Content side="right" align="start" sideOffset={8} collisionPadding={12} onOpenAutoFocus={(e) => e.preventDefault()}
          className="pointer-events-none z-50 w-72 rounded-[16px] border border-danger/30 bg-card p-3 shadow-[var(--shadow-lg)]">
          <p className="mb-2 text-xs font-semibold text-muted">{round.competition} · {round.category}</p>
          <ProblemList problems={problems} />
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

type CardProps = { problemsOf: (id: string) => Problem[]; focused: string[]; colourOf: (r: TimetableRound) => string; onOpen: (r: TimetableRound) => void };

function RoomColumn({ breaks, labelled, room, range, day, blocks, items, problemsOf, focused, colourOf, onOpen, onBlock }: CardProps & {
  room: TimetableRoom;
  breaks: { name: string; start: number; end: number }[];
  labelled: boolean;
  range: { start: number; end: number };
  day: string;
  blocks: { id: string; start: number; end: number; note: string | null }[];
  items: Placed[];
  onBlock: (id: string) => void;
}) {
  const t = useTranslations("timetable");
  const { setNodeRef, isOver } = useDroppable({ id: room.id });
  // A blocked time takes its own column beside any round placed over it, so both stay visible.
  const side = lanes([...blocks, ...items.map((i) => ({ id: i.round.id, start: i.start, end: i.end }))]);
  const column = (id: string) => {
    const at = side.get(id)!;
    return { left: `calc(${(at.lane / at.of) * 100}% + 2px)`, width: `calc(${100 / at.of}% - 4px)` };
  };
  // a room with clashing rounds gets wider so each card stays readable
  const wide = Math.max(1, ...[...side.values()].map((v) => v.of));
  return (
    <div className="flex flex-col border-l border-border/60" style={{ flex: `${wide} 1 0%`, minWidth: `${wide * 7.5}rem` }}>
      <div className="sticky top-0 z-30 h-14 border-b border-border bg-primary-soft px-2.5 py-2">
        <p className="truncate text-sm font-bold">{room.name}</p>
        <p className="truncate text-[11px] text-muted" title={room.building ?? undefined}>{t("capacity", { count: room.capacity })}{room.building ? ` · ${room.building}` : ""}</p>
      </div>
      <div
        ref={setNodeRef}
        data-room={room.id}
        aria-label={room.name}
        role="group"
        className={cn("relative", isOver && "bg-primary-soft")}
        style={{ height: (range.end - range.start) * PX }}
      >
        {Array.from({ length: (range.end - range.start) / 30 }, (_, i) => (
          <div key={i} aria-hidden className={cn("absolute inset-x-0 border-t", i % 2 ? "border-dashed border-border/40" : "border-border/70")} style={{ top: i * 30 * PX }} />
        ))}
        {breaks.map((b, i) => (
          <div key={i} aria-hidden={!labelled} className="pointer-events-none absolute inset-x-0 flex items-center justify-center overflow-hidden bg-[repeating-linear-gradient(45deg,var(--warning-soft),var(--warning-soft)_6px,transparent_6px,transparent_12px)] text-[11px] font-bold text-foreground"
            style={{ top: (b.start - range.start) * PX, height: (b.end - b.start) * PX }}>
            {labelled && <span className="truncate rounded-full bg-card px-2">{b.name || t("day.break")}</span>}
          </div>
        ))}
        {blocks.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => onBlock(b.id)}
            aria-label={t("block.remove", { time: `${clock(b.start)}–${clock(b.end)}`, room: room.name })}
            className="absolute flex items-start gap-1 overflow-hidden rounded-[10px] bg-[repeating-linear-gradient(45deg,transparent,transparent_6px,var(--border)_6px,var(--border)_12px)] px-2 py-1 text-xs font-medium text-muted"
            style={{ top: (b.start - range.start) * PX, height: (b.end - b.start) * PX, ...column(b.id) }}
          >
            <Ban className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate rounded bg-card px-1">{b.note || t("block.blocked")}</span>
          </button>
        ))}
        {items.map((i) => (
          <RoundCard
            key={`${day}:${i.round.id}`}
            round={i.round}
            time={clock(i.start)}
            problems={problemsOf(i.round.id)}
            focused={focused.includes(i.round.id)}
            colour={colourOf(i.round)}
            onOpen={() => onOpen(i.round)}
            style={{ position: "absolute", top: (i.start - range.start) * PX + 2, height: (i.end - i.start) * PX - 4, ...column(i.round.id) }}
          />
        ))}
      </div>
    </div>
  );
}

/** Rounds with no room or time. Also where a card is dropped to take it off the timetable. */
function Tray({ rounds, dragging, problemsOf, focused, colourOf, onOpen }: CardProps & { rounds: TimetableRound[]; dragging: boolean }) {
  const t = useTranslations("timetable.tray");
  const { setNodeRef, isOver } = useDroppable({ id: TRAY });
  const hidden = rounds.length === 0 && !dragging;
  return (
    <section ref={setNodeRef} aria-label={t("title", { count: rounds.length })}
      className={cn("shrink-0 rounded-[20px] border border-dashed border-warning/60 bg-warning-soft p-2", isOver && "border-primary bg-primary-soft", hidden && "hidden")}>
      <h2 className="px-1 pb-1 text-xs font-bold">{rounds.length ? t("title", { count: rounds.length }) : t("drop")}</h2>
      <div className="mac-scroll flex max-h-32 flex-wrap gap-2 overflow-y-auto">
        {rounds.map((r) => (
          <RoundCard key={r.id} round={r} problems={problemsOf(r.id)} focused={focused.includes(r.id)} colour={colourOf(r)} onOpen={() => onOpen(r)} style={{ width: "11rem" }} />
        ))}
      </div>
    </section>
  );
}

const panel = "z-50 max-h-[min(28rem,70vh)] w-[min(26rem,calc(100vw-1.5rem))] overflow-y-auto rounded-[20px] border border-border bg-card p-3 shadow-[var(--shadow-lg)]";

/** All clashes behind one button, grouped by kind; pointing at one lights up its rounds, choosing it goes there. */
function Warnings({ warnings, name, onJump, onPoint }: { warnings: TimetableWarning[]; name: (id?: string) => string; onJump: (w: TimetableWarning) => void; onPoint: (w: TimetableWarning | null) => void }) {
  const t = useTranslations("timetable.warnings");
  const [open, setOpen] = useState(false);
  if (warnings.length === 0)
    return <p role="status" className="flex min-h-11 items-center gap-1.5 rounded-full border border-success/30 bg-success-soft px-4 text-sm font-semibold text-success"><CheckCircle2 className="size-4" aria-hidden />{t("none")}</p>;
  const kinds = [...new Set(warnings.map((w) => w.type))];
  return (
    <P.Root open={open} onOpenChange={setOpen}>
      <P.Trigger asChild>
        <button type="button" className="press flex min-h-11 items-center gap-2 rounded-full border border-danger/40 bg-danger-soft px-4 text-sm font-bold text-danger shadow-sm">
          <AlertTriangle className="size-4" aria-hidden />{t("count", { count: warnings.length })}<ChevronDown className="size-4" aria-hidden />
        </button>
      </P.Trigger>
      <P.Portal>
        <P.Content align="end" sideOffset={8} collisionPadding={12} className={panel}>
          {kinds.map((kind) => {
            const list = warnings.filter((w) => w.type === kind);
            return (
              <section key={kind} className="mb-3 last:mb-0">
                <h3 className="flex items-center gap-2 px-2 text-sm font-bold"><AlertTriangle className="size-4 text-danger" aria-hidden />{t(`kind.${kind}`)}<span className="nums ml-auto rounded-full bg-danger-soft px-2 text-xs text-danger">{list.length}</span></h3>
                <p className="px-2 pb-1 pl-8 text-xs text-muted">{t(`fix.${kind}`)}</p>
                <ul>
                  {list.map((w, i) => (
                    <li key={i}>
                      <button type="button" onClick={() => { setOpen(false); onJump(w); }} onPointerEnter={(e) => e.pointerType === "mouse" && onPoint(w)} onPointerLeave={() => onPoint(null)}
                        className="press flex w-full items-center gap-2 rounded-[10px] py-2 pl-8 pr-2 text-left text-sm font-medium break-words [@media(hover:hover)]:hover:bg-primary-soft">
                        <span className="min-w-0 flex-1">{w.otherRoundId ? t("pair", { name: name(w.roundId), other: name(w.otherRoundId) }) : name(w.roundId)}</span>
                        <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

function Waiting({ waiting }: { waiting: Timetable["waiting"] }) {
  const t = useTranslations("timetable.waiting");
  const groups = waiting.byCategory.filter((c) => c.children > 0);
  return (
    <P.Root>
      <P.Trigger asChild>
        <button type="button" className="press flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold shadow-sm">
          <Hourglass className="size-4 text-primary" aria-hidden />{t("button")}
        </button>
      </P.Trigger>
      <P.Portal>
        <P.Content align="end" sideOffset={8} collisionPadding={12} className={panel}>
          <h2 className="text-sm font-bold">{t("title")}</h2>
          <p className="mb-2 text-sm text-muted">{t("summary", { minutes: waiting.totalMinutes, count: waiting.childrenWaiting })}</p>
          <ul className="space-y-1.5">
            {groups.map((c) => (
              <li key={c.id} className="rounded-[10px] bg-background px-3 py-2 text-sm">
                <p className="truncate font-semibold">{c.name}</p>
                <p className="nums text-muted">{t("group", { average: c.averageMinutes, longest: c.longestMinutes })}</p>
              </li>
            ))}
          </ul>
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

export function TimetableBoard({ data, queryKey, editionId, eventDates }: { data: Timetable; queryKey: string; editionId: string; eventDates: { from: string | null; to: string | null } }) {
  const t = useTranslations("timetable");
  const errors = useTranslations("seating.errors");
  const format = useFormatter();
  const locale = useLocale();
  const tz = useTimeZone() ?? "Asia/Colombo";
  const client = useQueryClient();
  const [picked, setDay] = useState<string | null>(null);
  const [open, setOpen] = useState<TimetableRound | null>(null);
  const [dialog, setDialog] = useState<"generate" | "block" | "day" | "times" | null>(null);
  const [blockId, setBlock] = useState<string | null>(null);
  const [focused, setFocused] = useState<string[]>([]);
  const [dragId, setDrag] = useState<string | null>(null);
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
  const breaks = data.dayPlan.breaks.map((b) => ({ name: b.name, start: minutesOf(`${day}T${b.start}`), end: minutesOf(`${day}T${b.end}`) }));
  const hours = { start: minutesOf(`${day}T${data.dayPlan.start}`), end: minutesOf(`${day}T${data.dayPlan.end}`) };
  const range = hourRange([...placed, ...data.rooms.flatMap(blocksOf), hours]);
  const unscheduled = data.rounds.filter((r) => !r.roomId || !r.startsAt);
  const name = (id?: string) => {
    const r = data.rounds.find((x) => x.id === id);
    if (!r) return "";
    // the round's own label only matters when the event has more than one
    const many = data.rounds.filter((x) => x.competition === r.competition && x.category === r.category).length > 1;
    return `${r.competition} (${r.category}${many ? `, ${r.label}` : ""})`;
  };
  const problemsOf = (id: string): Problem[] =>
    data.warnings.flatMap((w) => (w.roundId === id ? [{ type: w.type, other: name(w.otherRoundId), children: w.children ?? 0 }]
      : w.otherRoundId === id ? [{ type: w.type, other: name(w.roundId), children: w.children ?? 0 }] : []));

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

  const groups = [...new Set(data.rounds.map((r) => r.category))];
  const colourOf = (r: TimetableRound) => categoryColour(groups, r.category);
  const dragged = data.rounds.find((r) => r.id === dragId);

  /** Go to the day of a warned round, light up the rounds involved and scroll to the first. */
  function jump(w: TimetableWarning) {
    const round = data.rounds.find((r) => r.id === w.roundId);
    if (round?.startsAt) setDay(local(round.startsAt).slice(0, 10));
    setFocused([w.roundId, ...(w.otherRoundId ? [w.otherRoundId] : [])]);
    setTimeout(() => document.querySelector(`[data-round="${w.roundId}"]`)?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" }), 80);
    setTimeout(() => setFocused([]), 5000);
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setDrag(null);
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

  const header = (actions?: React.ReactNode) => <PageHeader title={t("title")} description={t("dragHint")} actions={actions} />;
  if (data.rounds.length === 0)
    return <>{header()}<EmptyState icon={<CalendarClock />} title={t("empty.title")} description={t("empty.description")} actions={<Button asChild><Link href="/competition/planning">{t("empty.action")}</Link></Button>} /></>;
  if (data.rooms.length === 0)
    return <>{header()}<EmptyState icon={<CalendarClock />} title={t("noRooms.title")} description={t("noRooms.description")} actions={<Button asChild><Link href="/setup/rooms">{t("noRooms.action")}</Link></Button>} /></>;

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col gap-3 [&>header]:mb-0 [&>header]:shrink-0">
      {header(
        <>
          <Warnings warnings={data.warnings} name={name} onJump={jump} onPoint={(w) => setFocused(w ? [w.roundId, ...(w.otherRoundId ? [w.otherRoundId] : [])] : [])} />
          <Waiting waiting={data.waiting} />
          <Button variant="secondary" className="min-h-11 rounded-full px-4" onClick={() => setDialog("times")}><Timer aria-hidden />{t("times.open")}</Button>
          <Button variant="secondary" className="min-h-11 rounded-full px-4" onClick={() => setDialog("day")}><Coffee aria-hidden />{t("day.open")}</Button>
          <Button variant="secondary" className="min-h-11 rounded-full px-4" onClick={() => setDialog("block")}><Ban aria-hidden />{t("block.add")}</Button>
          <Button className="min-h-11 rounded-full px-5" onClick={() => setDialog("generate")}><Sparkles aria-hidden />{t("generate.open")}</Button>
        </>,
      )}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label={t("days")} className="flex flex-wrap gap-2">
          {days.map((d) => (
            <button key={d} type="button" aria-pressed={d === day} onClick={() => setDay(d)}
              className={cn("press min-h-11 rounded-full border px-4 text-sm font-bold shadow-sm", d === day ? "border-transparent bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white" : "border-border bg-card text-muted")}>
              {format.dateTime(new Date(`${d}T12:00:00Z`), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
            </button>
          ))}
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-muted">
          {groups.map((g) => (
            <li key={g} className="flex items-center gap-1.5"><span aria-hidden className="size-3 rounded-full" style={{ background: categoryColour(groups, g) }} />{g}</li>
          ))}
        </ul>
      </div>
      <DndContext sensors={sensors} onDragStart={(e: DragStartEvent) => setDrag(String(e.active.id))} onDragEnd={onDragEnd} onDragCancel={() => setDrag(null)}>
        <Tray rounds={unscheduled} dragging={!!dragId} problemsOf={problemsOf} focused={focused} colourOf={colourOf} onOpen={setOpen} />
        <div className="mac-scroll relative h-[70vh] min-h-80 overflow-auto rounded-[20px] border border-border/60 bg-card shadow-[var(--shadow-md)] lg:h-auto lg:flex-1">
          <div className="flex min-w-full w-max">
            <div aria-hidden className="sticky left-0 z-40 w-14 shrink-0 bg-card">
              <div className="sticky top-0 h-14 border-b border-border bg-primary-soft" />
              <div className="relative text-[11px] font-bold text-primary" style={{ height: (range.end - range.start) * PX }}>
                {Array.from({ length: (range.end - range.start) / 60 }, (_, i) => (
                  <span key={i} className="nums absolute right-2 pt-0.5" style={{ top: i * 60 * PX }}>{clock(range.start + i * 60)}</span>
                ))}
              </div>
            </div>
            {data.rooms.map((room, i) => (
              <RoomColumn key={room.id} breaks={breaks} labelled={i === 0} room={room} day={day} range={range} blocks={blocksOf(room)} items={placed.filter((p) => p.roomId === room.id)}
                problemsOf={problemsOf} focused={focused} colourOf={colourOf} onOpen={setOpen} onBlock={setBlock} />
            ))}
          </div>
        </div>
        <DragOverlay dropAnimation={null}>
          {dragged && (
            <div className={cn(face(colourOf(dragged), false).className, "h-full w-full ring-2 ring-primary shadow-[var(--shadow-lg)]")} style={face(colourOf(dragged), false).style}>
              <CardFace round={dragged} warned={problemsOf(dragged.id).length > 0} colour={colourOf(dragged)} />
            </div>
          )}
        </DragOverlay>
      </DndContext>

      {open && (
        <PlaceDialog
          round={open}
          problems={<ProblemList problems={problemsOf(open.id)} />}
          rooms={data.rooms}
          time={open.startsAt ? local(open.startsAt) : `${day}T${clock(range.start)}`}
          onClose={() => setOpen(null)}
          onSave={(roomId, at) => { setOpen(null); void move(open, roomId, at); }}
        />
      )}
      {dialog === "times" && <EventTimesDialog editionId={editionId} locale={locale} timetableKey={queryKey} onClose={() => setDialog(null)} />}
      {dialog === "day" && <DayPlanDialog plan={data.dayPlan} queryKey={queryKey} onClose={() => setDialog(null)} />}
      {dialog === "block" && <BlockDialog rooms={data.rooms} day={day} onClose={() => setDialog(null)} />}
      {dialog === "generate" && <GenerateDialog plan={data.dayPlan} categories={data.waiting.byCategory} days={planned.length ? planned : [day]} onClose={() => setDialog(null)} />}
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
