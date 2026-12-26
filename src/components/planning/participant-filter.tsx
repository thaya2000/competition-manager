"use client";

import { GraduationCap, School, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import type { PlannerParticipant } from "@/lib/api/planning-types";
import { norm, schoolMix } from "./heat-board";

/** Search by name or ID and filter by school and grade: the single round and the heats share it. */
export function useParticipantFilter(members: PlannerParticipant[]) {
  const t = useTranslations("planning.planner");
  const [query, setQuery] = useState("");
  const [school, setSchool] = useState<string | null>(null);
  const [grade, setGrade] = useState("");
  const grades = [...new Set(members.map((p) => p.grade ?? "").filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const names = new Map(members.map((p) => [norm(p.school), p.school]));
  const q = norm(query);
  const active = !!q || school !== null || !!grade;
  const match = (p: PlannerParticipant) =>
    (school === null || norm(p.school) === school) && (!grade || p.grade === grade) && (!q || norm(`${p.name} ${p.indexNumber} ${p.personCode ?? ""} ${p.school}`).includes(q));
  const shown = members.filter(match).length;
  const controls = (
    <>
        <div className="relative md:min-w-0 md:flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-primary" aria-hidden />
          <Input type="search" aria-label={t("find")} placeholder={t("find")} value={query} onChange={(e) => setQuery(e.target.value)} className="h-11 rounded-full pl-12" />
        </div>
        <div className="md:w-60 md:shrink-0">
          <Combobox id="filter-school" slide icon={<School />} active={school !== null} aria-label={t("school")} placeholder={t("allSchools")} search={t("schoolSearch")}
            value={school ?? ""} onChange={(v) => setSchool(v || null)}
            options={[{ value: "", label: t("allSchools"), detail: String(members.length) }, ...schoolMix(members).parts.map(([key, count]) => ({ value: key, label: names.get(key) ?? key, detail: String(count) }))]} />
        </div>
        {grades.length > 1 && (
          <div className="md:w-36 md:shrink-0">
            <Combobox id="filter-grade" icon={<GraduationCap />} active={!!grade} aria-label={t("grade")} placeholder={t("allGrades")} value={grade} onChange={setGrade}
              options={[{ value: "", label: t("allGrades") }, ...grades.map((g) => ({ value: g, label: g, detail: String(members.filter((p) => p.grade === g).length) }))]} />
          </div>
        )}
        {active && (
          <button type="button" title={t("clearFilters")} aria-label={t("clearFilters")} onClick={() => { setQuery(""); setSchool(null); setGrade(""); }}
            className="press flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-primary shadow-sm">
            <X className="size-4" aria-hidden />
          </button>
        )}
        <p role="status" className="nums flex min-h-11 shrink-0 items-center justify-center rounded-full bg-card px-4 text-sm font-bold text-primary shadow-sm">{shown} / {members.length}</p>
    </>
  );
  return { match, active, shown, grades, controls };
}
