"use client";

import { useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Armchair, ChevronRight, Clock, DoorOpen, Flag } from "lucide-react";
import { categoryColour } from "@/components/category-colours";
import { Pill, ROUND_STATUS_TONE } from "@/components/status-badge";
import type { RoundRow } from "@/lib/api/planning-types";
import { cn } from "@/lib/utils";


const chip = (on: boolean) => cn("press flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold shadow-sm",
  on ? "border-transparent bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white" : "border-border bg-card");

/** How an event is run: one round, or heats and then a final. */
type Kind = "single" | "heats";
const kindOf = (r: RoundRow): Kind => (r.stage === "SINGLE" ? "single" : "heats");

/** One event: its rounds in order, and the final still to come. */
function EventCard({ rounds, colour }: { rounds: RoundRow[]; colour: string }) {
  const t = useTranslations("planning.rounds");
  const fmt = useFormatter();
  const first = rounds[0];
  const awaitingFinal = rounds.some((r) => r.stage === "HEAT") && !rounds.some((r) => r.stage === "FINAL");
  return (
    <li>
      <Link href={`/competition/planning/competition?id=${first.competitionId}`}
        className="press group flex h-full flex-col gap-2 rounded-[18px] border border-border bg-card p-3 shadow-sm transition-[box-shadow,translate] [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:shadow-[var(--shadow-md)]">
        <span className="flex items-center gap-2">
          <span aria-hidden className="h-5 w-1.5 shrink-0 rounded-full" style={{ background: colour }} />
          <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{first.competitionName}</span>
          <ChevronRight className="size-4 shrink-0 text-muted transition-transform [@media(hover:hover)]:group-hover:translate-x-0.5" aria-hidden />
        </span>
        <span className="flex flex-col gap-1.5">
          {rounds.map((r) => (
            <span key={r.id} className="block rounded-[12px] bg-background px-2.5 py-2">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-semibold">{r.label}</span>
                <span className="flex shrink-0 gap-1">
                  {r.needsReview && <Pill tone="warning">{t("needsReview")}</Pill>}
                  {/* seats are the Seating page's business; only marking changes what can be done here */}
                  {["MARKING", "LOCKED", "PUBLISHED"].includes(r.status) && <Pill tone={ROUND_STATUS_TONE[r.status]}>{t(r.status === "MARKING" ? "marking" : "done")}</Pill>}
                </span>
              </span>
              <span className="nums mt-1 flex flex-wrap items-center gap-x-3 text-xs text-muted">
                {r.seatCount > 0 && <span className="flex items-center gap-1"><Armchair className="size-3" aria-hidden />{t("seats", { count: r.seatCount })}</span>}
                {r.roomName && <span className="flex items-center gap-1"><DoorOpen className="size-3" aria-hidden />{r.roomName}</span>}
                {r.scheduledAt ? <span className="flex items-center gap-1"><Clock className="size-3" aria-hidden />{fmt.dateTime(new Date(r.scheduledAt), { weekday: "short", hour: "2-digit", minute: "2-digit" })}</span> : <span>{t("noTime")}</span>}
              </span>
            </span>
          ))}
          {awaitingFinal && (
            <span className="flex items-center gap-2 rounded-[12px] border border-dashed border-border px-2.5 py-1.5 text-xs font-medium text-muted">
              <Flag className="size-3" aria-hidden />{t("finalLater")}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

/** Every round, grouped by age group and then by event. */
export function RoundsBoard({ rows }: { rows: RoundRow[] }) {
  const t = useTranslations("planning.rounds");
  const [step, setStep] = useState<Kind | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const groups = [...new Set(rows.map((r) => r.categoryName))];
  const shown = rows.filter((r) => (!group || r.categoryName === group) && (!step || kindOf(r) === step));
  const events = (k: Kind | null) => new Set(rows.filter((r) => (!group || r.categoryName === group) && (!k || kindOf(r) === k)).map((r) => r.competitionId)).size;
  return (
    <div className="space-y-3">
      <div role="group" aria-label={t("byKind")} className="mac-scroll flex gap-2 overflow-x-auto pb-1">
        {([null, "single", "heats"] as const).map((k) => (
          <button key={k ?? "all"} type="button" aria-pressed={step === k} onClick={() => setStep(k)} className={chip(step === k)}>{t(`kind.${k ?? "all"}`)}<span className="nums">{events(k)}</span></button>
        ))}
      </div>
      {groups.length > 1 && (
        <div role="group" aria-label={t("byGroup")} className="mac-scroll flex gap-2 overflow-x-auto pb-1">
          {[null, ...groups].map((g) => (
            <button key={g ?? ""} type="button" aria-pressed={group === g} onClick={() => setGroup(g)}
              className={cn("press flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium", group === g ? "border-primary bg-primary-soft text-primary" : "border-border bg-card")}>
              {g && <span aria-hidden className="size-2.5 rounded-full" style={{ background: categoryColour(groups, g) }} />}{g ?? t("allGroups")}
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 && <p className="rounded-[14px] border border-dashed border-border px-4 py-8 text-center text-sm text-muted">{t("nothing")}</p>}
      {groups.map((g) => {
        const events = [...new Set(shown.filter((r) => r.categoryName === g).map((r) => r.competitionId))];
        if (!events.length) return null;
        return (
          <section key={g} aria-label={g}>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-bold"><span aria-hidden className="size-3 rounded-full" style={{ background: categoryColour(groups, g) }} />{g}</h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {/* a card keeps all of an event's rounds, so the flow is never half shown */}
              {events.map((id) => <EventCard key={id} rounds={rows.filter((r) => r.competitionId === id)} colour={categoryColour(groups, g)} />)}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
