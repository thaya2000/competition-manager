"use client";

import * as React from "react";
import * as P from "@radix-ui/react-popover";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertTriangle, Shuffle, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { StatusBadge } from "@/components/status-badge";
import type { Conflict } from "@/domain/seating";
import { utcToZonedInput } from "@/lib/judge/window";
import { cn } from "@/lib/utils";
import { generateSeating, setRoundSchedule, type SeatingResult } from "@/lib/api/planning";
import type { SeatingRound, SeatingRoom } from "@/lib/api/planning-types";

/** Column template shared by the rows and their headings. */
export const ROW_GRID = "xl:grid-cols-[2.75rem_minmax(9rem,1fr)_11rem_14.5rem_5.5rem_6.5rem_2.75rem]";

export function RoundRow({
  round, name, rooms, tz, conflicts, nameOf, selectable, checked, onToggle, onPatch, onFail,
}: {
  round: SeatingRound; name: string; rooms: SeatingRoom[]; tz: string; conflicts: Conflict[]; nameOf: (id: string) => string;
  selectable: boolean; checked: boolean; onToggle: () => void; onPatch: (p: Partial<SeatingRound>) => void;
  onFail: (r: Extract<SeatingResult, { ok: false }>) => void;
}) {
  const t = useTranslations("seating");
  const tc = useTranslations("common");
  const uid = React.useId();
  const editable = round.status === "DRAFT" || round.status === "SEATED";
  const serverTime = round.scheduledAt ? utcToZonedInput(new Date(round.scheduledAt), tz) : "";
  const [time, setTime] = React.useState(serverTime);
  const [seenTime, setSeenTime] = React.useState(serverTime);
  if (seenTime !== serverTime) { setSeenTime(serverTime); setTime(serverTime); }
  const [minutes, setMinutes] = React.useState(String(round.durationMinutes));
  const [seenMinutes, setSeenMinutes] = React.useState(round.durationMinutes);
  if (seenMinutes !== round.durationMinutes) { setSeenMinutes(round.durationMinutes); setMinutes(String(round.durationMinutes)); }
  const [pending, start] = React.useTransition();
  const [mode, setMode] = React.useState<"INDEX" | "RANDOM">("INDEX");
  const [seed, setSeed] = React.useState("");

  const save = (roomId: string | null, local: string, durationMinutes?: number) =>
    start(async () => {
      const res = await setRoundSchedule({ roundId: round.id, roomId, scheduledAt: local || null, durationMinutes });
      if (!res.ok) { setTime(serverTime); setMinutes(String(round.durationMinutes)); return onFail(res); }
      onPatch({ roomId, scheduledAt: res.scheduledAt, durationMinutes: res.durationMinutes });
    });

  const order = () =>
    start(async () => {
      const res = await generateSeating({ roundId: round.id, mode, seed: mode === "RANDOM" && seed !== "" ? Number(seed) : undefined });
      if (!res.ok) return onFail(res);
      toast.success(res.seed != null ? t("order.doneSeed", { seed: res.seed }) : t("order.done"));
      if (res.seed != null) setSeed(String(res.seed));
    });

  const full = `${name} ${round.label}`;
  const problems = conflicts.map((c) =>
    c.type === "capacity" ? t("conflict.capacity", { seats: c.seats, capacity: c.capacity })
    : nameOf(c.withRoundId) ? t("conflict.overlap", { name: nameOf(c.withRoundId) }) : t("conflict.overlapGeneric"));
  const field = "h-11 rounded-[12px] text-sm";
  const missing = (empty: boolean) => editable && empty && "border-warning/60 bg-warning-soft";

  return (
    <li className={cn("relative px-3 py-1.5", conflicts.length > 0 && "bg-danger-soft/40")}>
      <span aria-hidden className={cn("absolute inset-y-2 left-0 w-1 rounded-r-full", conflicts.length ? "bg-danger" : round.status !== "DRAFT" ? "bg-success" : !round.roomId || !round.scheduledAt ? "bg-warning" : "bg-primary/40")} />
      <div className={cn("grid grid-cols-2 items-center gap-2 sm:grid-cols-4", ROW_GRID)}>
        <div className="col-span-2 flex min-w-0 items-center sm:col-span-4 xl:contents">
          <label className={cn("flex size-11 shrink-0 items-center justify-center", selectable ? "cursor-pointer" : "invisible")}>
            <input type="checkbox" disabled={!selectable} checked={checked} onChange={onToggle} aria-label={t("round.select", { name: full })} className="size-5 accent-[var(--primary)]" />
          </label>
          <p className="min-w-0 flex-1">
            <span className="block truncate font-semibold leading-snug" title={full}>{name} <span className="font-medium text-muted">{round.stage === "SINGLE" ? "" : round.label}</span></span>
            {problems.length > 0 ? (
              <span role="alert" className="flex items-center gap-1 text-xs font-semibold text-danger" title={problems.join(". ")}>
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">{problems.join(". ")}</span>
              </span>
            ) : (
              <span className="nums flex items-center gap-1 text-xs text-muted"><Users className="size-3.5" aria-hidden />{round.stage === "FINAL" && round.seats === 0 ? t("round.afterHeats") : t("round.seats", { count: round.seats })}</span>
            )}
          </p>
        </div>
        <div className="col-span-2 flex flex-col justify-center xl:col-span-1">
        <Select aria-label={`${full}: ${t("round.room")}`} className={cn(field, missing(!round.roomId))} disabled={!editable || pending} value={round.roomId ?? ""}
          onChange={(e) => save(e.target.value || null, time)}>
          <option value="">{t("round.noRoom")}</option>
          {rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.capacity}){round.allowedRoomIds.length && !round.allowedRoomIds.includes(r.id) ? ` · ${tc("notForEvent")}` : ""}</option>)}
        </Select>
        </div>
        <div className="col-span-2 flex flex-col justify-center xl:col-span-1">
        <Input aria-label={`${full}: ${t("round.time")}`} type="datetime-local" className={cn(field, "nums", missing(!time))} disabled={!editable || pending} value={time}
          onChange={(e) => setTime(e.target.value)} onBlur={() => { if (time !== serverTime) save(round.roomId, time); }} />
        </div>
        <Input aria-label={`${full}: ${t("slot.label")}`} title={t("slot.label")} type="number" inputMode="numeric" min={5} max={1440} step={5} className={cn(field, "nums text-center")} disabled={!editable || pending} value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          onBlur={() => {
            const n = Math.round(Number(minutes));
            if (!Number.isFinite(n) || n < 5 || n > 1440) { setMinutes(String(round.durationMinutes)); return; }
            if (n !== round.durationMinutes) save(round.roomId, time, n);
          }} />
        <span className="flex justify-start xl:justify-center"><StatusBadge status={round.status} /></span>
        {editable && (
          <P.Root>
            <P.Trigger asChild>
              <button type="button" title={t("order.title")} aria-label={`${full}: ${t("order.title")}`} className="press flex size-11 items-center justify-center justify-self-end rounded-full border border-border bg-card text-primary shadow-sm">
                <Shuffle className="size-4" aria-hidden />
              </button>
            </P.Trigger>
            <P.Portal>
              <P.Content align="end" sideOffset={6} collisionPadding={12} className="z-50 w-72 space-y-3 rounded-[16px] border border-border bg-card p-4 shadow-[var(--shadow-lg)]">
                <p className="font-semibold">{t("order.title")}</p>
                <div>
                  <Label htmlFor={`${uid}-mode`}>{t("order.mode")}</Label>
                  <Select id={`${uid}-mode`} className="h-11 text-base" value={mode} onChange={(e) => setMode(e.target.value as "INDEX" | "RANDOM")}>
                    <option value="INDEX">{t("order.INDEX")}</option>
                    <option value="RANDOM">{t("order.RANDOM")}</option>
                  </Select>
                </div>
                {mode === "RANDOM" && (
                  <div>
                    <Label htmlFor={`${uid}-seed`}>{t("order.seed")}</Label>
                    <Input id={`${uid}-seed`} inputMode="numeric" pattern="[0-9]*" className="h-11 text-base" value={seed} aria-describedby={`${uid}-seed-h`}
                      onChange={(e) => setSeed(e.target.value.replace(/\D/g, "").slice(0, 9))} />
                    <p id={`${uid}-seed-h`} className="mt-1 text-xs text-muted">{t("order.seedHint")}</p>
                  </div>
                )}
                <Button size="lg" className="w-full" loading={pending} disabled={round.seats === 0} onClick={order}>{t("order.generate")}</Button>
                {round.seats === 0 && <p className="text-xs text-muted">{t("order.noSeats")}</p>}
              </P.Content>
            </P.Portal>
          </P.Root>
        )}
      </div>
    </li>
  );
}
