"use client";

import Link from "next/link";
import { ArrowRight, Download, Trophy } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Loaded, useApi } from "@/components/setup/staff-page";
import type { ResultCompetition } from "@/lib/api/results";

function Results({ comps }: { comps: ResultCompetition[] }) {
  const t = useTranslations("results");
  const crumbs = [{ label: t("crumb") }];

  if (comps.length === 0) {
    return (
      <>
        <PageHeader title={t("title")} description={t("subtitle")} crumbs={crumbs} />
        <EmptyState icon={<Trophy />} title={t("empty.title")} description={t("empty.body")} />
      </>
    );
  }

  const groups = new Map<string, typeof comps>();
  for (const c of comps) groups.set(c.category, [...(groups.get(c.category) ?? []), c]);

  return (
    <>
      <PageHeader
        title={t("title")} description={t("subtitle")} crumbs={crumbs}
        actions={<Button asChild variant="secondary"><a href="/api/export/results"><Download />{t("exportAll")}</a></Button>}
      />
      <div className="space-y-8">
        {[...groups].map(([category, list]) => (
          <section key={category}>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">{category}</h2>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((c) => {
                const decisive = c.rounds.filter((r) => r.stage !== "HEAT");
                const last = decisive[decisive.length - 1] ?? c.rounds[c.rounds.length - 1];
                return (
                  <li key={c.id}>
                    <Link href={`/results/competition?id=${c.id}`} className="press block rounded-[12px]">
                      <Card className="h-full p-4 [@media(hover:hover)]:hover:border-primary">
                        <div className="flex items-start justify-between gap-2">
                          <p className="min-w-0 font-semibold leading-tight">{c.name}</p>
                          {last ? <StatusBadge status={last.status} /> : <span className="text-xs text-muted">{t("noRounds")}</span>}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                          {c.rounds.map((r) => (
                            <span key={r.id}>{r.label}: {t(`status.${r.status}`)}</span>
                          ))}
                        </div>
                        {c.rounds.some((r) => r.needsReview) && <p className="mt-2 text-xs font-medium text-warning">{t("round.needsReview")}</p>}
                        {last?.approved && last.status !== "PUBLISHED" && <p className="mt-2 text-xs font-medium text-success">{t("panel.approvedTag")}</p>}
                        <ArrowRight className="mt-3 size-4 text-primary" aria-hidden />
                      </Card>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

export default function ResultsPage() {
  return <Loaded query={useApi<ResultCompetition[]>("/api/results/list-result-competitions")}>{(comps) => <Results comps={comps ?? []} />}</Loaded>;
}
