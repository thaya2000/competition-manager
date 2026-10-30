"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertTriangle, ArrowRight, CheckCircle2, DoorOpen, Shuffle, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/states";
import { detectConflicts, peakLoad, type Conflict, type SchedRound } from "@/domain/seating";
import { localized } from "@/lib/i18n/localized";
import { utcToZonedInput } from "@/lib/judge/window";
import { cn } from "@/lib/utils";
import { generateSeating, markSeated, setRoundSchedule, type SeatingResult } from "@/server/actions/seating";
import type { SeatingRound, SeatingRoom } from "@/server/queries/seating";

type Filter = "all" | "unscheduled" | "conflicts" | "draft";
const MIN = 60_000;

export function SeatingBoard({ rounds: initial, rooms, tz }: { rounds: SeatingRound[]; rooms: SeatingRoom[]; tz: string }) {
  const t = useTranslations("seating");
  const locale = useLocale();
  const [rounds, setRounds] = React.useState(initial);
  const [seenInitial, setSeenInitial] = React.useState(initial);
  if (seenInitial !== initial) { setSeenInitial(initial); setRounds(initial); } // adopt fresh server data
  const [filter, setFilter] = React.useState<Filter>("all");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [seating, startSeating] = React.useTransition();

  const sched: SchedRound[] = React.useMemo(
    () => rounds.map((r) => ({ id: r.id, roomId: r.roomId, startMs: r.scheduledAt ? Date.parse(r.scheduledAt) : null, seats: r.seats, durationMs: Math.max(1, r.durationMinutes) * MIN })),
    [rounds],
  );
  const conflicts = React.useMemo(() => detectConflicts(sched, rooms), [sched, rooms]);
  const byId = React.useMemo(() => new Map(rounds.map((r) => [r.id, r])), [rounds]);

  const ready = (r: SeatingRound) => r.status === "DRAFT" && !!r.roomId && !!r.scheduledAt && r.seats > 0;
  const shown = rounds.filter((r) =>
    filter === "all" ? true
    : filter === "unscheduled" ? !r.roomId || !r.scheduledAt
    : filter === "conflicts" ? conflicts.has(r.id)
    : r.status === "DRAFT",
  );
  const readyIds = rounds.filter(ready).map((r) => r.id);
  const chosen = [...selected].filter((id) => readyIds.includes(id));

  const patch = (id: string, p: Partial<SeatingRound>) => setRounds((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const fail = (res: Extract<SeatingResult, { ok: false }>) => toast.error(t(`errors.${res.error}`));

  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const onSeated = () =>
    startSeating(async () => {
      const res = await markSeated({ roundIds: chosen });
      if (!res.ok) { fail(res); return; }
      setRounds((rs) => rs.map((r) => (res.seated.includes(r.id) ? { ...r, status: "SEATED" } : r)));
      setSelected(new Set());
      toast.success(t("seatedDone", { count: res.seated.length }));
      if (res.skipped.length) toast.warning(t("seatedSkipped", { count: res.skipped.length }));
    });

  if (rounds.length === 0) {
    return (
      <EmptyState icon={<Users />} title={t("emptyTitle")} description={t("emptyDesc")} actions={<Button asChild><Link href="/competition/rounds">{t("emptyAction")}</Link></Button>} />
    );
  }

  const filters: Filter[] = ["all", "unscheduled", "conflicts", "draft"];

  return (
    <div className="space-y-6 pb-24">
      <section aria-labelledby="rooms-h" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="rooms-h" className="text-base font-semibold">{t("rooms")}</h2>
        </div>
        <p className="text-xs text-muted">{t("slot.hint")}</p>
        {rooms.length === 0 ? (
          <Card className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-muted">
            <span>{t("noRooms")}</span>
            <Button asChild variant="secondary"><Link href="/setup/rooms"><DoorOpen aria-hidden /> {t("addRooms")}</Link></Button>
          </Card>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rooms.map((room) => {
              const peak = peakLoad(sched, room.id);
              const pct = room.capacity > 0 ? Math.min(100, Math.round((peak / room.capacity) * 100)) : 0;
              const over = peak > room.capacity;
              return (
                <li key={room.id}>
                  <Card className="p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="min-w-0 break-words font-medium">{room.name}{room.building ? <span className="text-muted"> · {room.building}</span> : null}</p>
                      <p className={cn("nums shrink-0 text-xs", over ? "font-semibold text-danger" : "text-muted")}>
                        {peak === 0 ? t("roomIdle") : over ? t("roomOver") : t("roomPeak", { seats: peak, capacity: room.capacity })}
                      </p>
                    </div>
                    <div role="progressbar" aria-valuemin={0} aria-valuemax={room.capacity} aria-valuenow={peak} aria-label={room.name} className="mt-3 h-2 overflow-hidden rounded-full bg-border">
                      <div className={cn("h-full rounded-full", over ? "bg-danger" : pct > 85 ? "bg-warning" : "bg-primary")} style={{ width: `${pct}%` }} />
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label={t("title")} className="space-y-3">
        <div className="flex flex-wrap gap-2" role="group">
          {filters.map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
              className={cn("press min-h-11 rounded-full border px-4 text-sm font-medium", filter === f ? "border-primary bg-primary-soft text-primary" : "border-border bg-card text-muted [@media(hover:hover)]:hover:text-foreground")}>
              {t(`filter.${f}`)}
            </button>
          ))}
          {readyIds.length > 0 && (
            <button type="button" className="press min-h-11 rounded-full px-3 text-sm font-medium text-primary" onClick={() => setSelected(new Set(readyIds))}>{t("selectAll")}</button>
          )}
        </div>

        {shown.length === 0 ? (
          <p className="rounded-[12px] border border-dashed border-border px-5 py-8 text-center text-sm text-muted">{t("noMatch")}</p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {shown.map((r) => (
              <RoundCard
                key={r.id}
                round={r}
                rooms={rooms}
                tz={tz}
                locale={locale}
                conflicts={conflicts.get(r.id) ?? []}
                nameOf={(id) => { const o = byId.get(id); return o ? localized(locale, o.competition.name, o.competition.nameTa) + " · " + o.label : ""; }}
                selectable={ready(r)}
                checked={selected.has(r.id)}
                onToggle={() => toggle(r.id)}
                onPatch={(p) => patch(r.id, p)}
                onFail={fail}
              />
            ))}
          </ul>
        )}
      </section>

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border bg-card/95 p-3 shadow-[var(--shadow-lg)] backdrop-blur md:bottom-4">
        <Link href="/competition/judges" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted [@media(hover:hover)]:hover:text-foreground">
          {t("next")} <ArrowRight className="size-4" aria-hidden />
        </Link>
        <Button size="lg" disabled={chosen.length === 0} loading={seating} onClick={onSeated}>
          <CheckCircle2 aria-hidden /> {chosen.length > 0 ? t("markSeatedCount", { count: chosen.length }) : t("markSeated")}
        </Button>
      </div>
    </div>
  );
}

function RoundCard({
  round, rooms, tz, locale, conflicts, nameOf, selectable, checked, onToggle, onPatch, onFail,
}: {
  round: SeatingRound; rooms: SeatingRoom[]; tz: string; locale: string; conflicts: Conflict[]; nameOf: (id: string) => string;
  selectable: boolean; checked: boolean; onToggle: () => void; onPatch: (p: Partial<SeatingRound>) => void;
  onFail: (r: Extract<SeatingResult, { ok: false }>) => void;
}) {
  const t = useTranslations("seating");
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
  const room = rooms.find((r) => r.id === round.roomId);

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

  const name = localized(locale, round.competition.name, round.competition.nameTa);
  const category = localized(locale, round.category.name, round.category.nameTa);

  return (
    <li>
      <Card className={cn("p-4", conflicts.length > 0 && "border-danger/50")}>
        <div className="flex items-start gap-3">
          {selectable ? (
            <input type="checkbox" checked={checked} onChange={onToggle} aria-label={t("round.select", { name: `${name} ${round.label}` })} className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]" />
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">{category}</p>
            <p className="break-words font-semibold">{name} <span className="font-normal text-muted">· {round.label}</span></p>
            <p className="nums mt-0.5 text-sm text-muted">{t("round.seats", { count: round.seats })}</p>
          </div>
          <StatusBadge status={round.status} />
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor={`${uid}-room`}>{t("round.room")}</Label>
            <Select id={`${uid}-room`} className="h-11 text-base" disabled={!editable || pending} value={round.roomId ?? ""}
              onChange={(e) => save(e.target.value || null, time)}>
              <option value="">{t("round.noRoom")}</option>
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.capacity})</option>)}
            </Select>
          </div>
          <div>
            <Label htmlFor={`${uid}-time`}>{t("round.time")}</Label>
            <Input id={`${uid}-time`} type="datetime-local" className="h-11 text-base" disabled={!editable || pending} value={time}
              onChange={(e) => setTime(e.target.value)} onBlur={() => { if (time !== serverTime) save(round.roomId, time); }} />
          </div>
          <div>
            <Label htmlFor={`${uid}-len`}>{t("slot.label")}</Label>
            <Input id={`${uid}-len`} type="number" inputMode="numeric" min={5} max={1440} step={5} className="h-11 text-base" disabled={!editable || pending} value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              onBlur={() => {
                const n = Math.round(Number(minutes));
                if (!Number.isFinite(n) || n < 5 || n > 1440) { setMinutes(String(round.durationMinutes)); return; }
                if (n !== round.durationMinutes) save(round.roomId, time, n);
              }} />
          </div>
        </div>

        {conflicts.length > 0 && (
          <ul className="mt-3 space-y-1.5" aria-label={t("filter.conflicts")}>
            {conflicts.map((c, i) => (
              <li key={i} className="flex items-start gap-2 rounded-[8px] bg-danger-soft px-3 py-2 text-sm text-danger">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  {c.type === "capacity"
                    ? t("conflict.capacity", { seats: c.seats, capacity: c.capacity })
                    : nameOf(c.withRoundId) ? t("conflict.overlap", { name: nameOf(c.withRoundId) }) : t("conflict.overlapGeneric")}
                </span>
              </li>
            ))}
          </ul>
        )}
        {room && round.seats > 0 && conflicts.length === 0 && (
          <p className="sr-only">{t("round.capacityShort", { seats: round.seats, capacity: room.capacity })}</p>
        )}

        {round.status === "DRAFT" || round.status === "SEATED" ? (
          <details className="mt-3 border-t border-border pt-3">
            <summary className="press flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-primary">
              <Shuffle className="size-4" aria-hidden /> {t("order.title")}
            </summary>
            <div className="mt-2 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div>
                <Label htmlFor={`${uid}-mode`}>{t("order.mode")}</Label>
                <Select id={`${uid}-mode`} className="h-11 text-base" value={mode} onChange={(e) => setMode(e.target.value as "INDEX" | "RANDOM")}>
                  <option value="INDEX">{t("order.INDEX")}</option>
                  <option value="RANDOM">{t("order.RANDOM")}</option>
                </Select>
              </div>
              {mode === "RANDOM" ? (
                <div>
                  <Label htmlFor={`${uid}-seed`}>{t("order.seed")}</Label>
                  <Input id={`${uid}-seed`} inputMode="numeric" pattern="[0-9]*" className="h-11 text-base" value={seed} aria-describedby={`${uid}-seed-h`}
                    onChange={(e) => setSeed(e.target.value.replace(/\D/g, "").slice(0, 9))} />
                  <p id={`${uid}-seed-h`} className="mt-1 text-xs text-muted">{t("order.seedHint")}</p>
                </div>
              ) : <div />}
              <Button variant="secondary" size="lg" loading={pending} disabled={round.seats === 0} onClick={order}>{t("order.generate")}</Button>
            </div>
            {round.seats === 0 && <p className="mt-2 text-xs text-muted">{t("order.noSeats")}</p>}
          </details>
        ) : null}
      </Card>
    </li>
  );
}
