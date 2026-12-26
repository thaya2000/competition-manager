"use client";

import { useTranslations } from "next-intl";
import type { PlannerParticipant } from "@/lib/api/planning-types";
import { hue, norm } from "./heat-board";
import { useParticipantFilter } from "./participant-filter";

/** Everyone in one round, in running order: search by name or ID, filter by school and grade. */
export function SingleRoundList({ members }: { members: PlannerParticipant[] }) {
  const t = useTranslations("planning.planner");
  const { match, grades, shown: count, controls } = useParticipantFilter(members);
  const shown = members.map((p, i) => ({ p, order: i + 1 })).filter(({ p }) => match(p));

  return (
    <section aria-label={t("allParticipants")} className="flex min-w-0 flex-col overflow-hidden rounded-[20px] border border-border/60 bg-card shadow-[var(--shadow-md)] lg:min-h-0 lg:flex-1">
      <div className="flex shrink-0 flex-col gap-2 border-b border-border bg-primary-soft/60 p-3 md:flex-row md:items-center">
        {controls}
      </div>
      <ol className="mac-scroll grid max-h-[26rem] grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] content-start gap-2.5 overflow-y-auto p-3 lg:max-h-none lg:flex-1">
        {shown.map(({ p, order }) => (
          <li key={p.id} className="flex items-center gap-2.5 rounded-[14px] border border-border bg-card px-2.5 py-2 shadow-sm">
            <span aria-hidden className="nums flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold" style={{ color: `color-mix(in srgb, ${hue(norm(p.school))} 70%, var(--foreground))`, background: `color-mix(in srgb, ${hue(norm(p.school))} 16%, var(--card))` }}>
              {order}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate font-semibold leading-snug" title={p.name}>{p.name}</span>
                <span className="nums shrink-0 text-[11px] text-muted">{p.indexNumber}</span>
              </span>
              <span className="block truncate text-xs text-muted" title={p.school}>{p.school}</span>
              {p.personCode && <span className="nums block text-[11px] text-muted">{p.personCode}{grades.length > 1 && p.grade ? ` · ${p.grade}` : ""}</span>}
            </span>
          </li>
        ))}
      </ol>
      {count === 0 && <p className="px-4 pb-6 text-center text-sm text-muted">{t("noMatch")}</p>}
    </section>
  );
}
