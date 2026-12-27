"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Coffee, Clock, Hourglass, Minus, Plus, Sparkles, Timer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { InfoHint } from "@/components/ui/info-hint";
import { Field, Input, Select } from "@/components/ui/input";
import { type DayPlan, addRoomBlock, generateTimetable, type Timetable, type TimetableRoom, type TimetableRound } from "@/lib/api/timetable";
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
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.capacity}){round.allowedRoomIds.length && !round.allowedRoomIds.includes(r.id) ? ` · ${c("notForEvent")}` : ""}</option>)}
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

export function GenerateDialog({ categories, days: initial, plan, onClose }: {
  plan: DayPlan;
  categories: Timetable["waiting"]["byCategory"];
  days: string[];
  onClose: () => void;
}) {
  const t = useTranslations("timetable.generate");
  const c = useTranslations("common");
  const [days, setDays] = useState(() => initial.map((date) => ({ date, start: plan.start, end: plan.end })));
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
  const minutes = Math.max(0, Math.min(240, Number(gap) || 0));
  const card = "rounded-[16px] border border-border bg-card p-3 shadow-sm";
  const step = "press flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary disabled:opacity-40";
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !pending && onClose()}
      title={<span className="flex items-center gap-2">{t("title")}<InfoHint>{t("description")}</InfoHint></span>}
      size="lg"
      footer={
        <>
          <Button variant="secondary" className="min-h-11" disabled={pending} onClick={onClose}>{c("cancel")}</Button>
          <Button className="min-h-11" loading={pending} disabled={!ready} onClick={run}><Sparkles aria-hidden />{pending ? t("working") : t("run")}</Button>
        </>
      }
    >
      <div className="space-y-3">
        <section className={card} aria-labelledby="gen-days">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 id="gen-days" className="flex items-center gap-2 text-sm font-bold"><Clock className="size-4 text-primary" aria-hidden />{t("days")}</h3>
            {days.length < 14 && (
              <button type="button" onClick={() => setDays((l) => [...l, { date: "", start: plan.start, end: plan.end }])}
                className="press -my-2 flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-semibold text-primary [@media(hover:hover)]:hover:bg-primary-soft">
                <Plus className="size-4" aria-hidden />{t("addDay")}
              </button>
            )}
          </div>
          <div aria-hidden className="mb-1 hidden gap-2 text-xs font-medium text-muted sm:flex">
            <span className={cn("grid flex-1 gap-2", days.length > 1 ? "grid-cols-[1.2fr_1fr_1fr_2.75rem]" : "grid-cols-[1.2fr_1fr_1fr]")}><span>{t("date")}</span><span>{t("opens")}</span><span>{t("closes")}</span></span>
          </div>
          <div className="space-y-2">
            {days.map((d, i) => (
              <div key={i} className={cn("grid items-center gap-2", days.length > 1 ? "grid-cols-[1fr_2.75rem] sm:grid-cols-[1.2fr_1fr_1fr_2.75rem]" : "sm:grid-cols-[1.2fr_1fr_1fr]")}>
                <Input type="date" aria-label={t("date")} className="h-11 w-full min-w-0 text-base" value={d.date} onChange={(e) => edit(i, "date", e.target.value)} />
                {days.length > 1 && (
                  <Button variant="ghost" size="icon" className="size-11 sm:order-last" aria-label={t("removeDay")} onClick={() => setDays((l) => l.filter((_, j) => j !== i))}><Trash2 aria-hidden /></Button>
                )}
                {/* a row of their own on a phone, so AM and PM are never cut off */}
                <div className="col-span-full grid grid-cols-2 gap-2 sm:contents">
                  <Input type="time" aria-label={t("opens")} className="h-11 w-full min-w-0 text-base" value={d.start} onChange={(e) => edit(i, "start", e.target.value)} />
                  <Input type="time" aria-label={t("closes")} className="h-11 w-full min-w-0 text-base" value={d.end} onChange={(e) => edit(i, "end", e.target.value)} />
                </div>
              </div>
            ))}
          </div>
        </section>

        {plan.breaks.length > 0 && (
          <p className={cn(card, "nums flex flex-wrap items-center gap-x-3 gap-y-1 text-sm")}>
            <Coffee className="size-4 text-primary" aria-hidden />
            {plan.breaks.map((b, i) => <span key={i} className="font-semibold">{b.name} <span className="font-normal text-muted">{b.start}–{b.end}</span></span>)}
          </p>
        )}
        <section className={cn(card, "flex flex-wrap items-center justify-between gap-2")}>
          <label htmlFor="gen-gap" className="flex items-center gap-2 text-sm font-bold"><Timer className="size-4 text-primary" aria-hidden />{t("gap")}</label>
          <div className="flex items-center gap-2">
            <button type="button" className={step} aria-label={t("less")} disabled={minutes <= 0} onClick={() => setGap(String(Math.max(0, minutes - 5)))}><Minus className="size-4" aria-hidden /></button>
            <Input id="gen-gap" type="number" inputMode="numeric" min={0} max={240} className="nums h-11 w-16 text-center text-base font-bold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" value={gap} onChange={(e) => setGap(e.target.value)} />
            <span className="text-sm text-muted">{t("unit")}</span>
            <button type="button" className={step} aria-label={t("more")} disabled={minutes >= 240} onClick={() => setGap(String(Math.min(240, minutes + 5)))}><Plus className="size-4" aria-hidden /></button>
          </div>
        </section>

        <section className={card} aria-labelledby="gen-priority">
          <div className="mb-2 flex items-center gap-2">
            <h3 id="gen-priority" className="flex items-center gap-2 text-sm font-bold"><Hourglass className="size-4 text-primary" aria-hidden />{t("priority")}</h3>
            <InfoHint>{t("priorityHint")}</InfoHint>
            {priority.length > 0 && (
              <button type="button" onClick={() => setPriority([])} className="press -my-2 ml-auto min-h-11 rounded-full px-3 text-sm font-semibold text-primary [@media(hover:hover)]:hover:bg-primary-soft">{t("clear")}</button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {categories.map((k) => {
              const n = priority.indexOf(k.id) + 1;
              return (
                <button key={k.id} type="button" aria-pressed={n > 0} onClick={() => toggle(k.id)}
                  className={cn("press flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold", n > 0 ? "border-transparent bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white shadow-sm" : "border-border bg-background")}>
                  {n > 0 && <span className="nums flex size-5 items-center justify-center rounded-full bg-white text-xs text-[#b4470f]">{n}</span>}{k.name}
                </button>
              );
            })}
          </div>
        </section>
        {failed && <p role="alert" className="text-sm text-danger">{t("failed")}</p>}
      </div>
    </Dialog>
  );
}
