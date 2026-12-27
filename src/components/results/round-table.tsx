"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Info, Keyboard } from "lucide-react";
import { MedalBadge, Pill, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/ui/info-hint";
import { DEFAULT_SIZE, PagingBar } from "@/components/ui/paging-bar";
import { cn } from "@/lib/utils";
import type { RoundResultsView } from "@/lib/api/results";

/** One round: a summary line, the winners panel, and the ranked table. */
export function RoundTable({ round, children }: { round: RoundResultsView; children?: React.ReactNode }) {
  const t = useTranslations("results");
  const [at, setAt] = useState(1);
  const [size, setSize] = useState(DEFAULT_SIZE);
  const isHeat = round.stage === "HEAT";
  const submitted = round.judges.filter((j) => j.submitted).length;
  const tieScore = round.advanceNotice?.score.toFixed(2);
  // Empty mark columns say nothing, so they appear once there is something to show.
  const marked = round.rows.some((r) => r.average !== null || r.judgeTotals.some((v) => v !== null));
  const pages = Math.max(1, Math.ceil(round.rows.length / size));
  const page = Math.min(at, pages);
  const ranked = round.rows.some((r) => r.winner);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[18px] border border-border bg-card p-2 pl-4 shadow-sm">
        <StatusBadge status={round.status} />
        {round.needsReview && <Pill tone="warning">{t("round.needsReview")}</Pill>}
        <p className="text-sm text-muted"><b className="nums text-base text-foreground">{round.rows.length}</b> {t("detail.participants")}</p>
        <div className="flex items-center gap-2">
          <p className="nums text-sm text-muted">{round.judges.length ? t("round.judgesIn", { done: submitted, total: round.judges.length }) : t("detail.noJudges")}</p>
          <span aria-hidden className="flex w-16 gap-1">
            {round.judges.map((j) => <span key={j.slot} className={cn("h-1.5 flex-1 rounded-full", j.submitted ? "bg-success" : "bg-border")} />)}
          </span>
        </div>
        {isHeat && <InfoHint>{t("round.heatNext")}</InfoHint>}
        <span className="ml-auto" />
        {(round.status === "SEATED" || round.status === "MARKING") && (
          <Button asChild className="min-h-11 rounded-full"><Link href={`/competition/marks?round=${round.id}`}><Keyboard />{t("detail.enterMarks")}</Link></Button>
        )}
      </div>

      {isHeat && round.advanceNotice && (
        <p role="status" className="flex items-start gap-2 rounded-[14px] bg-info-soft px-4 py-2.5 text-sm text-info">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t("round.tieNotice", { heat: round.label, actual: round.advanceNotice.actual, count: round.advanceNotice.advanceCount, score: tieScore ?? "" })}
        </p>
      )}

      {/* winners lead once there are some */}
      {ranked && children}

      {round.rows.length === 0 ? (
        <p className="rounded-[18px] border border-dashed border-border px-5 py-10 text-center text-sm text-muted">{t("round.noSeats")}</p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-[18px] border border-border bg-card shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-primary-soft text-[11px] font-bold uppercase tracking-wide text-primary">
                <tr className="[&>th]:px-4 [&>th]:py-2.5">
                  {marked && <th scope="col" className="w-16">{t("table.place")}</th>}
                  <th scope="col">{t("table.name")}</th>
                  <th scope="col" className="hidden md:table-cell">{t("table.school")}</th>
                  {marked && round.judges.map((j) => (
                    <th key={j.slot} scope="col" className="hidden w-24 !text-right sm:table-cell" title={j.name}>{t("table.judge", { slot: j.slot })}</th>
                  ))}
                  {marked && <th scope="col" className="w-28 !text-right">{t("table.average")}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {round.rows.slice((page - 1) * size, page * size).map((r) => (
                  <tr key={r.seatId} className={cn("[&>td]:px-4 [&>td]:py-2", r.winner && "bg-accent-soft/60", r.tieAdvance && "bg-warning-soft/70", r.attendance === "ABSENT" && "text-muted")}>
                    {marked && <td>{r.place !== null ? <MedalBadge place={r.place} /> : <span aria-label={t("table.unranked")}>–</span>}</td>}
                    <td>
                      <span className="break-words font-bold leading-5">{r.name}</span>
                      <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
                        {!r.present && r.attendance === "ABSENT" && <Pill>{t("outcome.absent")}</Pill>}
                        {isHeat && r.advances && <Pill tone="success">{t("outcome.advances")}</Pill>}
                        {r.tieAdvance && <Pill tone="warning">{t("outcome.tie")}</Pill>}
                      </span>
                      <span className="nums block text-xs text-muted">{r.indexNumber}</span>
                      <span className="block text-xs text-muted md:hidden">{r.school}</span>
                    </td>
                    <td className="hidden text-muted md:table-cell">{r.school}</td>
                    {marked && r.judgeTotals.map((v, i) => (
                      <td key={i} className="nums hidden text-right sm:table-cell">{v === null ? "–" : v.toFixed(2)}</td>
                    ))}
                    {marked && (
                      <td className="nums text-right">
                        {r.average === null ? "–" : <span className="inline-block min-w-16 rounded-full bg-primary-soft px-2.5 py-1 text-center text-base font-bold text-primary">{r.average.toFixed(2)}</span>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PagingBar page={page} pageCount={pages} total={round.rows.length} size={size} onPage={setAt} onSize={(n) => { setSize(n); setAt(1); }} />
        </>
      )}

      {!ranked && children}
    </div>
  );
}
