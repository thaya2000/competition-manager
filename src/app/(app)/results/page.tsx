"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, BadgeCheck, ChevronRight, Download, Trophy } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/ui/info-hint";
import { Select } from "@/components/ui/input";
import { DEFAULT_SIZE, PagingBar } from "@/components/ui/paging-bar";
import { Tabs } from "@/components/ui/tabs";
import { Loaded, useApi } from "@/components/setup/staff-page";
import type { ResultCompetition } from "@/lib/api/results";
import { cn } from "@/lib/utils";

const VIEWS = ["all", "open", "approve", "published"] as const;
type View = (typeof VIEWS)[number];
const DOT: Record<string, string> = { DRAFT: "bg-border", SEATED: "bg-info", MARKING: "bg-warning", LOCKED: "bg-success", PUBLISHED: "bg-success" };

/** The round that decides the winners: the last one that is not a heat. */
const decider = (c: ResultCompetition) => c.rounds.filter((r) => r.stage !== "HEAT").at(-1) ?? c.rounds.at(-1);
const viewOf = (c: ResultCompetition): Exclude<View, "all"> => {
  const s = decider(c)?.status;
  return s === "PUBLISHED" ? "published" : s === "LOCKED" ? "approve" : "open";
};

function Results({ comps }: { comps: ResultCompetition[] }) {
  const t = useTranslations("results");
  const [view, setView] = useState<View>("all");
  const [age, setAge] = useState("");
  const [at, setAt] = useState(1);
  const [size, setSize] = useState(DEFAULT_SIZE);

  if (comps.length === 0) {
    return (
      <>
        <PageHeader title={t("title")} description={t("subtitle")} />
        <EmptyState icon={<Trophy />} title={t("empty.title")} description={t("empty.body")} />
      </>
    );
  }

  const ages = [...new Set(comps.map((c) => c.category))];
  const inAge = comps.filter((c) => !age || c.category === age);
  const lists: Record<View, ResultCompetition[]> = {
    all: inAge,
    open: inAge.filter((c) => viewOf(c) === "open"),
    approve: inAge.filter((c) => viewOf(c) === "approve"),
    published: inAge.filter((c) => viewOf(c) === "published"),
  };
  const list = lists[view];
  const pages = Math.max(1, Math.ceil(list.length / size));
  const page = Math.min(at, pages);

  return (
    <>
      <PageHeader
        title={t("title")} description={t("subtitle")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select aria-label={t("list.age")} className="h-11 w-48 rounded-full text-sm" value={age} onChange={(e) => { setAge(e.target.value); setAt(1); }}>
              <option value="">{t("list.allAges")}</option>
              {ages.map((a) => <option key={a} value={a}>{a}</option>)}
            </Select>
            <Button asChild variant="secondary" className="min-h-11 rounded-full"><a href="/api/export/results"><Download />{t("exportAll")}</a></Button>
          </div>
        }
      />
      <Tabs
        value={view} onValueChange={(v) => { setView(v as View); setAt(1); }}
        items={VIEWS.map((v) => ({ value: v, label: t(`list.${v}`), count: lists[v].length }))}
      >
        <div className="mt-2">
          {list.length === 0 ? (
            <EmptyState icon={<Trophy />} title={t("list.none")} />
          ) : (
            <>
              <div className="overflow-hidden rounded-[18px] border border-border bg-card shadow-sm">
                <table className="w-full text-left text-sm">
                  <thead className="bg-primary-soft text-[11px] font-bold uppercase tracking-wide text-primary">
                    <tr className="[&>th]:px-4 [&>th]:py-2.5">
                      <th scope="col">{t("list.event")}</th>
                      <th scope="col" className="hidden md:table-cell">
                        <span className="flex items-center gap-1.5">{t("list.rounds")}<InfoHint>{t("list.legend")}</InfoHint></span>
                      </th>
                      <th scope="col" className="w-36">{t("list.status")}</th>
                      <th scope="col" className="w-10"><span className="sr-only">{t("list.open_row")}</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {list.slice((page - 1) * size, page * size).map((c) => {
                      const last = decider(c);
                      return (
                        <tr key={c.id} className="group relative transition-colors [&>td]:px-4 [&>td]:py-2 [@media(hover:hover)]:hover:bg-primary-soft/50">
                          <td>
                            <div className="flex min-h-11 items-center gap-3">
                              <span aria-hidden className="hidden size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-xs font-bold text-white shadow-sm sm:flex">
                                {[...c.name].slice(0, 2).join("").toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                {/* the link covers the whole row */}
                                <Link href={`/results/competition?id=${c.id}`} className="break-words font-bold leading-5 after:absolute after:inset-0">{c.name}</Link>
                                <p className="mt-0.5"><span className="inline-block rounded-full bg-primary-soft px-2 text-[11px] font-semibold text-primary">{c.category}</span></p>
                              </div>
                            </div>
                          </td>
                          <td className="hidden md:table-cell">
                            <ul className="flex flex-wrap gap-1.5">
                              {c.rounds.map((r) => (
                                <li key={r.id} title={t(`status.${r.status}`)} className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-0.5 text-xs font-semibold text-muted">
                                  <span aria-hidden className={cn("size-2 rounded-full", DOT[r.status])} />
                                  {r.label}
                                  <span className="sr-only">{t(`status.${r.status}`)}</span>
                                </li>
                              ))}
                            </ul>
                          </td>
                          <td>
                            {last ? <StatusBadge status={last.status} /> : <span className="text-xs text-muted">{t("noRounds")}</span>}
                            {c.rounds.some((r) => r.needsReview) && <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-warning"><AlertTriangle className="size-3.5" aria-hidden />{t("round.needsReview")}</p>}
                            {last?.approved && last.status !== "PUBLISHED" && <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-success"><BadgeCheck className="size-3.5" aria-hidden />{t("panel.approvedTag")}</p>}
                          </td>
                          <td className="!px-2">
                            <ChevronRight aria-hidden className="size-5 text-primary transition-transform [@media(hover:hover)]:group-hover:translate-x-0.5" />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PagingBar className="mt-3" page={page} pageCount={pages} total={list.length} size={size} onPage={setAt} onSize={(n) => { setSize(n); setAt(1); }} />
            </>
          )}
        </div>
      </Tabs>
    </>
  );
}

export default function ResultsPage() {
  return <Loaded query={useApi<ResultCompetition[]>("/api/results/list-result-competitions")}>{(comps) => <Results comps={comps ?? []} />}</Loaded>;
}
