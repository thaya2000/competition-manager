"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowRight, CheckCircle2, DoorOpen, List, Search, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/states";
import { detectConflicts, type SchedRound } from "@/domain/seating";
import { localized } from "@/lib/i18n/localized";
import { cn } from "@/lib/utils";
import { markSeated, type SeatingResult } from "@/lib/api/planning";
import type { SeatingRound, SeatingRoom } from "@/lib/api/planning-types";
import { RoomPlan } from "./room-plan";
import { ROW_GRID, RoundRow } from "./round-row";

type Filter = "all" | "unscheduled" | "conflicts" | "draft";
const MIN = 60_000;

export function SeatingBoard({ rounds: initial, rooms, tz }: { rounds: SeatingRound[]; rooms: SeatingRoom[]; tz: string }) {
  const t = useTranslations("seating");
  const locale = useLocale();
  const [rounds, setRounds] = React.useState(initial);
  const [seenInitial, setSeenInitial] = React.useState(initial);
  if (seenInitial !== initial) { setSeenInitial(initial); setRounds(initial); } // adopt fresh server data
  const [filter, setFilter] = React.useState<Filter>("all");
  const [view, setView] = React.useState<"list" | "rooms">("list");
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [seating, startSeating] = React.useTransition();

  const sched: SchedRound[] = React.useMemo(
    () => rounds.map((r) => ({ id: r.id, roomId: r.roomId, startMs: r.scheduledAt ? Date.parse(r.scheduledAt) : null, seats: r.seats, durationMs: Math.max(1, r.durationMinutes) * MIN })),
    [rounds],
  );
  const conflicts = React.useMemo(() => detectConflicts(sched, rooms), [sched, rooms]);
  const byId = React.useMemo(() => new Map(rounds.map((r) => [r.id, r])), [rounds]);

  const ready = (r: SeatingRound) => r.status === "DRAFT" && !!r.roomId && !!r.scheduledAt && r.seats > 0;
  const titleOf = (r: SeatingRound) => [localized(locale, r.category.name, r.category.nameTa), localized(locale, r.competition.name, r.competition.nameTa), r.stage === "SINGLE" ? "" : r.label].filter(Boolean).join(" · ");
  const q = query.trim().toLowerCase();
  const passes = (r: SeatingRound, f: Filter) =>
    f === "all" ? true
    : f === "unscheduled" ? !r.roomId || !r.scheduledAt
    : f === "conflicts" ? conflicts.has(r.id)
    : r.status === "DRAFT";
  const shown = rounds.filter((r) => passes(r, filter) && (!q || titleOf(r).toLowerCase().includes(q)));
  const groups: { category: string; list: SeatingRound[] }[] = [];
  for (const r of shown) {
    const category = localized(locale, r.category.name, r.category.nameTa);
    if (groups.at(-1)?.category === category) groups.at(-1)!.list.push(r);
    else groups.push({ category, list: [r] });
  }
  const done = rounds.filter((r) => r.status !== "DRAFT").length;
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
    <div className="space-y-3 pb-24">
      <section className="flex flex-col gap-3 rounded-[20px] border border-border/60 bg-card p-3 shadow-[var(--shadow-md)]">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-48 flex-1">
            <p className="nums text-sm font-semibold">{t("progress", { done, total: rounds.length })}</p>
            <div role="progressbar" aria-valuemin={0} aria-valuemax={rounds.length} aria-valuenow={done} aria-label={t("progress", { done, total: rounds.length })} className="mt-1.5 h-2 overflow-hidden rounded-full bg-border">
              <div className="h-full rounded-full bg-gradient-to-r from-[#ee8a3c] to-[#b4470f] transition-[width] duration-500" style={{ width: `${(done / rounds.length) * 100}%` }} />
            </div>
          </div>
          <div role="radiogroup" aria-label={t("view.label")} className="flex h-11 gap-1 rounded-full bg-background p-1">
            {(["list", "rooms"] as const).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
                className={cn("press flex items-center gap-1.5 rounded-full px-3 text-sm font-semibold", view === v ? "bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white shadow-sm" : "text-muted")}>
                {v === "list" ? <List className="size-4" aria-hidden /> : <DoorOpen className="size-4" aria-hidden />}
                {t(`view.${v}`)}
              </button>
            ))}
          </div>
        </div>
        {view === "list" && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-primary" aria-hidden />
              <Input type="search" aria-label={t("search")} placeholder={t("search")} value={query} onChange={(e) => setQuery(e.target.value)} className="h-11 rounded-full pl-11" />
            </div>
            <div className="flex flex-wrap gap-2" role="group">
              {filters.map((f) => (
                <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
                  className={cn("press flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm font-semibold", filter === f ? "border-primary bg-primary-soft text-primary" : "border-border bg-card text-muted [@media(hover:hover)]:hover:text-foreground")}>
                  {t(`filter.${f}`)}
                  <span className={cn("nums min-w-6 rounded-full px-1.5 text-xs", f === "conflicts" && conflicts.size ? "bg-danger text-white" : "bg-background")}>{rounds.filter((r) => passes(r, f)).length}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {rooms.length === 0 && (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-muted">
          <span>{t("noRooms")}</span>
          <Button asChild variant="secondary"><Link href="/setup/rooms"><DoorOpen aria-hidden /> {t("addRooms")}</Link></Button>
        </Card>
      )}

      {view === "rooms" ? (
        <RoomPlan rounds={rounds} rooms={rooms} tz={tz} titleOf={titleOf} clashes={new Set(conflicts.keys())} />
      ) : shown.length === 0 ? (
        <p className="rounded-[20px] border border-dashed border-border px-5 py-8 text-center text-sm text-muted">{t("noMatch")}</p>
      ) : (
        <>
          <div aria-hidden className={cn("hidden gap-2 px-3 text-xs font-semibold text-muted xl:grid", ROW_GRID)}>
            <span /><span>{t("round.event")}</span><span>{t("round.room")}</span><span>{t("round.time")}</span><span className="text-center">{t("round.minutes")}</span><span className="text-center">{t("round.status")}</span><span />
          </div>
          {groups.map((g) => (
            <section key={g.category} aria-label={g.category} className="overflow-hidden rounded-[20px] border border-border/60 bg-card shadow-[var(--shadow-md)]">
              <h2 className="flex items-center justify-between bg-primary-soft px-4 py-2 text-sm font-bold text-primary">
                {g.category}
                <span className="nums text-xs font-semibold">{t("progress", { done: g.list.filter((r) => r.status !== "DRAFT").length, total: g.list.length })}</span>
              </h2>
              <ul className="divide-y divide-border">
                {g.list.map((r) => (
                  <RoundRow
                    key={r.id}
                    round={r}
                    name={localized(locale, r.competition.name, r.competition.nameTa)}
                    rooms={rooms}
                    tz={tz}
                    conflicts={conflicts.get(r.id) ?? []}
                    nameOf={(id) => { const o = byId.get(id); return o ? titleOf(o) : ""; }}
                    selectable={ready(r)}
                    checked={selected.has(r.id)}
                    onToggle={() => toggle(r.id)}
                    onPatch={(p) => patch(r.id, p)}
                    onFail={fail}
                  />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-end gap-2 rounded-[22px] border border-border/60 bg-card/95 p-2 sm:justify-between sm:rounded-full sm:pl-5 shadow-[var(--shadow-lg)] backdrop-blur md:bottom-2">
        <p className="nums hidden text-sm font-semibold sm:block">{t("readyCount", { count: readyIds.length })}</p>
        <div className="flex flex-wrap items-center gap-2">
          {readyIds.length > 0 && (
            <button type="button" className="press min-h-11 rounded-full px-3 text-sm font-semibold text-primary" onClick={() => setSelected(new Set(readyIds))}>{t("selectAll")}</button>
          )}
          <Button size="lg" className="rounded-full" disabled={chosen.length === 0} loading={seating} onClick={onSeated}>
            <CheckCircle2 aria-hidden /> {chosen.length > 0 ? t("markSeatedCount", { count: chosen.length }) : t("markSeated")}
          </Button>
          <Button asChild variant="secondary" size="lg" className="rounded-full">
            <Link href="/competition/judges" aria-label={t("nextAction")}><span className="hidden sm:inline">{t("nextAction")}</span> <ArrowRight aria-hidden /></Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
