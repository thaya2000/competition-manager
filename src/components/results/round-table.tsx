import { getTranslations } from "next-intl/server";
import { Info } from "lucide-react";
import { MedalBadge, Pill, StatusBadge } from "@/components/status-badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { RoundResultsView } from "@/server/queries/results";

/** Ranked table for one round: place, index, name, school, each judge total, average. */
export async function RoundTable({ round, children }: { round: RoundResultsView; children?: React.ReactNode }) {
  const t = await getTranslations("results");
  const isHeat = round.stage === "HEAT";
  const submitted = round.judges.filter((j) => j.submitted).length;
  const tieScore = round.advanceNotice?.score.toFixed(2);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{round.label}</h2>
          <p className="nums text-xs text-muted">{t("round.judgesIn", { done: submitted, total: round.judges.length })}</p>
        </div>
        <div className="flex items-center gap-2">
          {round.needsReview && <Pill tone="warning">{t("round.needsReview")}</Pill>}
          <StatusBadge status={round.status} />
        </div>
      </div>

      {isHeat && round.advanceNotice && (
        <p role="status" className="flex items-start gap-2 border-b border-border bg-info-soft px-4 py-2.5 text-sm text-info sm:px-5">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t("round.tieNotice", { heat: round.label, actual: round.advanceNotice.actual, count: round.advanceNotice.advanceCount, score: tieScore ?? "" })}
        </p>
      )}

      {round.rows.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-muted">{t("round.noSeats")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th scope="col" className="w-14 px-4 py-2.5 font-medium">{t("table.place")}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t("table.index")}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t("table.name")}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t("table.school")}</th>
                {round.judges.map((j) => (
                  <th key={j.slot} scope="col" className="px-3 py-2.5 text-right font-medium" title={j.name}>{t("table.judge", { slot: j.slot })}</th>
                ))}
                <th scope="col" className="px-4 py-2.5 text-right font-medium">{t("table.average")}</th>
              </tr>
            </thead>
            <tbody>
              {round.rows.map((r) => (
                <tr
                  key={r.seatId}
                  className={cn(
                    "border-b border-border last:border-0",
                    r.winner && "bg-accent-soft/60",
                    r.tieAdvance && "bg-warning-soft/70",
                    !r.present && "text-muted",
                  )}
                >
                  <td className="px-4 py-2.5">{r.place !== null ? <MedalBadge place={r.place} /> : <span aria-label={t("table.unranked")}>–</span>}</td>
                  <td className="nums px-3 py-2.5 text-muted">{r.indexNumber}</td>
                  <td className="px-3 py-2.5 font-medium">
                    {r.name}
                    <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
                      {!r.present && r.attendance === "ABSENT" && <Pill>{t("outcome.absent")}</Pill>}
                      {isHeat && r.advances && <Pill tone="success">{t("outcome.advances")}</Pill>}
                      {r.tieAdvance && <Pill tone="warning">{t("outcome.tie")}</Pill>}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">{r.school}</td>
                  {r.judgeTotals.map((v, i) => (
                    <td key={i} className="nums px-3 py-2.5 text-right">{v === null ? "–" : v.toFixed(2)}</td>
                  ))}
                  <td className="nums px-4 py-2.5 text-right text-base font-semibold">{r.average === null ? "–" : r.average.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {children && <div className="border-t border-border p-4 sm:p-5">{children}</div>}
    </Card>
  );
}
