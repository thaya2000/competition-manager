"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Swords, DoorOpen, Clock } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { cn } from "@/lib/utils";
import { formatClock, useL } from "./hooks";
import type { MarkingRow } from "@/server/queries/dashboard";

/** Dots + count: one dot per expected judge, filled when that sheet is submitted. */
function JudgesCell({ row }: { row: MarkingRow }) {
  const t = useTranslations("dashboard.marking");
  const expected = Math.max(row.judgesExpected, row.judgesAssigned);
  const short = row.judgesAssigned < row.judgesExpected;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="flex gap-1" aria-hidden>
        {Array.from({ length: expected }, (_, i) => (
          <span key={i} className={cn("size-2 rounded-full transition-colors duration-300", i < row.submitted ? "bg-success" : "bg-border")} />
        ))}
      </span>
      <span className={cn("nums text-sm font-medium", short && "text-warning")}>{t("judgesOf", { submitted: row.submitted, expected })}</span>
    </span>
  );
}

export function MarkingTable({ rows, tz }: { rows: MarkingRow[]; tz: string }) {
  const t = useTranslations("dashboard.marking");
  const locale = useLocale();
  const l = useL();
  const time = (r: MarkingRow) => (r.scheduledAt ? formatClock(r.scheduledAt, locale, tz) : t("noTime"));
  return (
    <section aria-labelledby="marking-title">
      <Card>
        <CardHeader>
          <div>
            <CardTitle id="marking-title">{t("title")}</CardTitle>
            <CardDescription>{t("desc")}</CardDescription>
          </div>
        </CardHeader>
        {rows.length === 0 ? (
          <div className="p-5 sm:p-6">
            <EmptyState
              icon={<Swords />}
              title={t("emptyTitle")}
              description={t("emptyDesc")}
              actions={
                <Button asChild variant="secondary" className="min-h-11">
                  <Link href="/competition/rounds">{t("emptyAction")}</Link>
                </Button>
              }
            />
          </div>
        ) : (
          <>
            {/* Phones: stacked rows. */}
            <ul className="mt-3 divide-y divide-border md:hidden">
              {rows.map((r) => (
                <li key={r.id} className="px-5 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium leading-snug">{l(r.competition)}</p>
                      <p className="text-xs text-muted">{l(r.category)} · {r.label}</p>
                    </div>
                    <StatusBadge status={r.status} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-muted">
                    <span className="inline-flex items-center gap-1"><DoorOpen className="size-3.5" aria-hidden />{r.room ?? t("noRoom")}</span>
                    <span className="inline-flex items-center gap-1"><Clock className="size-3.5" aria-hidden /><span className="nums">{time(r)}</span></span>
                    <JudgesCell row={r} />
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-3 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-y border-border text-xs uppercase tracking-wide text-muted">
                    <th scope="col" className="px-6 py-2.5 font-medium">{t("competition")}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t("round")}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t("status")}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t("room")}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t("judges")}</th>
                    <th scope="col" className="px-6 py-2.5 text-right font-medium">{t("time")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((r) => (
                    <tr key={r.id} className="[@media(hover:hover)]:hover:bg-primary-soft/40">
                      <th scope="row" className="px-6 py-3 font-medium">
                        <span className="block leading-snug">{l(r.competition)}</span>
                        <span className="block text-xs font-normal text-muted">{l(r.category)}</span>
                      </th>
                      <td className="px-3 py-3 text-muted">{r.label}</td>
                      <td className="px-3 py-3"><StatusBadge status={r.status} /></td>
                      <td className="px-3 py-3 text-muted">{r.room ?? t("noRoom")}</td>
                      <td className="px-3 py-3"><JudgesCell row={r} /></td>
                      <td className="nums px-6 py-3 text-right text-muted">{time(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </section>
  );
}
