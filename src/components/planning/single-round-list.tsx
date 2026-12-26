"use client";

import { GraduationCap, School, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import type { PlannerParticipant } from "@/lib/api/planning-types";
import { hue, norm, schoolMix } from "./heat-board";

/** Everyone in one round, in running order: search by name or ID, filter by school and grade. */
export function SingleRoundList({ members }: { members: PlannerParticipant[] }) {
  const t = useTranslations("planning.planner");
  const [query, setQuery] = useState("");
  const [school, setSchool] = useState<string | null>(null);
  const [grade, setGrade] = useState("");
  const grades = [...new Set(members.map((p) => p.grade ?? "").filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const names = new Map(members.map((p) => [norm(p.school), p.school]));
  const q = norm(query);
  const shown = members
    .map((p, i) => ({ p, order: i + 1 }))
    .filter(({ p }) => (school === null || norm(p.school) === school) && (!grade || p.grade === grade) && (!q || norm(`${p.name} ${p.indexNumber} ${p.personCode ?? ""} ${p.school}`).includes(q)));

  return (
    <section aria-label={t("allParticipants")} className="flex min-w-0 flex-col overflow-hidden rounded-[20px] border border-border/60 bg-card shadow-[var(--shadow-md)] lg:min-h-0 lg:flex-1">
      <div className="flex shrink-0 flex-col gap-2 border-b border-border bg-primary-soft/60 p-3 md:flex-row md:items-center">
        <div className="relative md:min-w-0 md:flex-[3]">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-primary" aria-hidden />
          <Input type="search" aria-label={t("find")} placeholder={t("find")} value={query} onChange={(e) => setQuery(e.target.value)} className="h-11 rounded-full pl-12" />
        </div>
        <div className="md:min-w-0 md:flex-[2]">
          <Combobox id="single-school" slide icon={<School />} active={school !== null} aria-label={t("school")} placeholder={t("allSchools")} search={t("schoolSearch")}
            value={school ?? ""} onChange={(v) => setSchool(v || null)}
            options={[{ value: "", label: t("allSchools"), detail: String(members.length) }, ...schoolMix(members).parts.map(([key, count]) => ({ value: key, label: names.get(key) ?? key, detail: String(count) }))]} />
        </div>
        {grades.length > 1 && (
          <div className="md:w-44 md:shrink-0">
            <Combobox id="single-grade" icon={<GraduationCap />} active={!!grade} aria-label={t("grade")} placeholder={t("allGrades")} value={grade} onChange={setGrade}
              options={[{ value: "", label: t("allGrades") }, ...grades.map((g) => ({ value: g, label: g, detail: String(members.filter((p) => p.grade === g).length) }))]} />
          </div>
        )}
        {(query || school !== null || grade) && (
          <button type="button" title={t("clearFilters")} aria-label={t("clearFilters")} onClick={() => { setQuery(""); setSchool(null); setGrade(""); }}
            className="press flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-primary shadow-sm">
            <X className="size-4" aria-hidden />
          </button>
        )}
        <p role="status" className="nums flex min-h-11 shrink-0 items-center justify-center rounded-full bg-card px-4 text-sm font-bold text-primary shadow-sm">{shown.length} / {members.length}</p>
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
      {shown.length === 0 && <p className="px-4 pb-6 text-center text-sm text-muted">{t("noMatch")}</p>}
    </section>
  );
}
