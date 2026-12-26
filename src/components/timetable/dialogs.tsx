"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { addRoomBlock, generateTimetable, type Timetable, type TimetableRoom, type TimetableRound } from "@/lib/api/timetable";
import { cn } from "@/lib/utils";

/** Move a round without dragging (keyboard and phones). */
export function PlaceDialog({ round, rooms, time, problems, onClose, onSave }: {
  round: TimetableRound;
  problems: React.ReactNode;
  rooms: TimetableRoom[];
  time: string;
  onClose: () => void;
  onSave: (roomId: string | null, at: string | null) => void;
}) {
  const t = useTranslations("timetable.place");
  const c = useTranslations("common");
  const [roomId, setRoom] = useState(round.roomId ?? "");
  const [at, setAt] = useState(time);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`${round.competition}, ${round.label}`}
      description={round.movable ? t("description") : t("locked")}
      footer={
        <>
          <Button variant="secondary" className="min-h-11" onClick={onClose}>{c("cancel")}</Button>
          {round.movable && (
            <>
              {round.roomId && <Button variant="ghost" className="min-h-11" onClick={() => onSave(null, null)}>{t("unschedule")}</Button>}
              <Button className="min-h-11" disabled={!roomId || !at} onClick={() => onSave(roomId, at)}>{c("save")}</Button>
            </>
          )}
        </>
      }
    >
      <div className="mb-3 empty:hidden [&>ul:empty]:hidden">{problems}</div>
      <p className="mb-4 text-sm text-muted">{round.category}, {t("size", { count: round.participants, minutes: round.durationMinutes })}</p>
      {!round.movable && <p className="text-sm">{t("locked")}</p>}
      {round.movable && (
        <div className="grid gap-4">
          <Field label={t("room")} htmlFor="place-room" required>
            <Select id="place-room" className="h-11 text-base" value={roomId} onChange={(e) => setRoom(e.target.value)}>
              <option value="">{t("choose")}</option>
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.capacity})</option>)}
            </Select>
          </Field>
          <Field label={t("start")} htmlFor="place-at" required>
            <Input id="place-at" type="datetime-local" className="h-11 text-base" value={at} onChange={(e) => setAt(e.target.value)} />
          </Field>
        </div>
      )}
    </Dialog>
  );
}

export function BlockDialog({ rooms, day, onClose }: { rooms: TimetableRoom[]; day: string; onClose: () => void }) {
  const t = useTranslations("timetable.block");
  const c = useTranslations("common");
  const [roomId, setRoom] = useState(rooms[0]?.id ?? "");
  const [from, setFrom] = useState(`${day}T12:00`);
  const [until, setUntil] = useState(`${day}T13:00`);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const save = () =>
    start(async () => {
      const res = await addRoomBlock({ roomId, startsAt: from, endsAt: until, note });
      if (res.ok) onClose();
      else setFailed(true);
    });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("title")}
      description={t("description")}
      footer={
        <>
          <Button variant="secondary" className="min-h-11" onClick={onClose}>{c("cancel")}</Button>
          <Button className="min-h-11" loading={pending} disabled={!roomId || !from || !until || until <= from} onClick={save}>{t("save")}</Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label={t("room")} htmlFor="block-room" required>
          <Select id="block-room" className="h-11 text-base" value={roomId} onChange={(e) => setRoom(e.target.value)}>
            {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        </Field>
        <Field label={t("from")} htmlFor="block-from" required>
          <Input id="block-from" type="datetime-local" className="h-11 text-base" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label={t("until")} htmlFor="block-until" required>
          <Input id="block-until" type="datetime-local" className="h-11 text-base" value={until} onChange={(e) => setUntil(e.target.value)} />
        </Field>
        <Field label={t("note")} htmlFor="block-note" hint={t("noteHint")}>
          <Input id="block-note" className="h-11 text-base" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {failed && <p role="alert" className="text-sm text-danger">{t("failed")}</p>}
      </div>
    </Dialog>
  );
}

export function GenerateDialog({ categories, days: initial, onClose }: {
  categories: Timetable["waiting"]["byCategory"];
  days: string[];
  onClose: () => void;
}) {
  const t = useTranslations("timetable.generate");
  const c = useTranslations("common");
  const [days, setDays] = useState(() => initial.map((date) => ({ date, start: "08:00", end: "17:00" })));
  const [gap, setGap] = useState("5");
  const [priority, setPriority] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const edit = (i: number, key: "date" | "start" | "end", v: string) => setDays((list) => list.map((d, j) => (j === i ? { ...d, [key]: v } : d)));
  const toggle = (id: string) => setPriority((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const ready = days.length > 0 && days.every((d) => d.date && d.start && d.end && d.start < d.end);
  const run = () =>
    start(async () => {
      setFailed(false);
      const res = await generateTimetable({ days, priorityCategoryIds: priority, gapMinutes: Math.max(0, Math.min(240, Number(gap) || 0)), apply: true });
      if (!res.ok) return setFailed(true);
      if (res.unplaced.length) toast.warning(t("unplaced", { count: res.unplaced.length }));
      else toast.success(t("done"));
      onClose();
    });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !pending && onClose()}
      title={t("title")}
      description={t("description")}
      size="lg"
      footer={
        <>
          <Button variant="secondary" className="min-h-11" disabled={pending} onClick={onClose}>{c("cancel")}</Button>
          <Button className="min-h-11" loading={pending} disabled={!ready} onClick={run}>{pending ? t("working") : t("run")}</Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-muted">{t("description")}</p>
      <fieldset className="space-y-3">
        <legend className="mb-1 text-sm font-medium">{t("days")}</legend>
        {days.map((d, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <Input type="date" aria-label={t("date")} className="h-11 w-44 text-base" value={d.date} onChange={(e) => edit(i, "date", e.target.value)} />
            <Input type="time" aria-label={t("opens")} className="h-11 w-32 text-base" value={d.start} onChange={(e) => edit(i, "start", e.target.value)} />
            <Input type="time" aria-label={t("closes")} className="h-11 w-32 text-base" value={d.end} onChange={(e) => edit(i, "end", e.target.value)} />
            {days.length > 1 && (
              <Button variant="ghost" size="icon" className="size-11" aria-label={t("removeDay")} onClick={() => setDays((l) => l.filter((_, j) => j !== i))}><Trash2 aria-hidden /></Button>
            )}
          </div>
        ))}
        {days.length < 14 && (
          <Button variant="secondary" className="min-h-11" onClick={() => setDays((l) => [...l, { date: "", start: "08:00", end: "17:00" }])}><Plus aria-hidden />{t("addDay")}</Button>
        )}
      </fieldset>
      <div className="mt-5 max-w-40">
        <Field label={t("gap")} htmlFor="gen-gap">
          <Input id="gen-gap" type="number" inputMode="numeric" min={0} max={240} className="h-11 text-base" value={gap} onChange={(e) => setGap(e.target.value)} />
        </Field>
      </div>
      <fieldset className="mt-5">
        <legend className="text-sm font-medium">{t("priority")}</legend>
        <p className="mb-2 text-xs text-muted">{t("priorityHint")}</p>
        <div className="flex flex-wrap gap-2">
          {categories.map((k) => {
            const n = priority.indexOf(k.id) + 1;
            return (
              <button key={k.id} type="button" aria-pressed={n > 0} onClick={() => toggle(k.id)}
                className={cn("press min-h-11 rounded-full border px-4 text-sm font-medium", n > 0 ? "border-primary bg-primary text-primary-fg" : "border-border bg-card")}>
                {n > 0 && <span className="nums mr-1.5">{n}.</span>}{k.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      {failed && <p role="alert" className="mt-3 text-sm text-danger">{t("failed")}</p>}
    </Dialog>
  );
}
