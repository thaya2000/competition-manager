"use client";

import { School, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { PlannerParticipant } from "@/lib/api/planning-types";
import { hue, norm, schoolMix } from "./heat-board";

/** Everyone in one round, in running order, with a name search and a school filter. */
export function SingleRoundList({ members }: { members: PlannerParticipant[] }) {
  const t = useTranslations("planning.planner");
  const [query, setQuery] = useState("");
  const [school, setSchool] = useState<string | null>(null);
  const names = new Map(members.map((p) => [norm(p.school), p.school]));
  const q = norm(query);
  const shown = members
    .map((p, i) => ({ p, order: i + 1 }))
    .filter(({ p }) => (school === null || norm(p.school) === school) && (!q || norm(`${p.name} ${p.indexNumber}`).includes(q)));

  return (
    <section aria-label={t("allParticipants")} className="flex min-w-0 flex-col overflow-hidden rounded-[20px] border border-border/60 bg-card shadow-[var(--shadow-md)] lg:min-h-0 lg:flex-1">
      <div className="flex shrink-0 flex-col gap-2 border-b border-border bg-primary-soft/60 p-3 sm:flex-row sm:items-center">
        <div className="relative sm:w-64 sm:shrink-0">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input type="search" aria-label={t("find")} placeholder={t("find")} value={query} onChange={(e) => setQuery(e.target.value)} className="h-11 rounded-full pl-10" />
        </div>
        <div className="sm:w-96 sm:min-w-0">
          <Combobox id="single-school" slide icon={<School />} active={school !== null} aria-label={t("school")} placeholder={t("allSchools")} search={t("schoolSearch")}
            value={school ?? ""} onChange={(v) => setSchool(v || null)}
            options={[{ value: "", label: t("allSchools"), detail: String(members.length) }, ...schoolMix(members).parts.map(([key, count]) => ({ value: key, label: names.get(key) ?? key, detail: String(count) }))]} />
        </div>
        <p role="status" className="nums px-1 text-sm font-semibold text-muted sm:ml-auto">{shown.length} / {members.length}</p>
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
            </span>
          </li>
        ))}
      </ol>
      {shown.length === 0 && <p className="px-4 pb-6 text-center text-sm text-muted">{t("noMatch")}</p>}
    </section>
  );
}
