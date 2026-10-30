"use client";

import { useTranslations } from "next-intl";
import { AlertCircle, CheckCircle2, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fmt } from "./criterion-control";
import { blockingCount, maxTotal, missingMarks, seatState, seatTotal } from "./marking-utils";
import type { JudgeCriterion, JudgeSeat } from "./types";

export function ReviewPanel({
  seats,
  criteria,
  readOnly,
  onFix,
  onSubmit,
}: {
  seats: JudgeSeat[];
  criteria: JudgeCriterion[];
  readOnly: boolean;
  onFix: (index: number) => void;
  onSubmit: () => void;
}) {
  const t = useTranslations("judge.review");
  const blocked = blockingCount(seats, criteria);
  const marked = seats.filter((s) => s.attendance === "PRESENT").length;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
        <h2 className="text-2xl font-semibold">{t("title")}</h2>
        <p className="text-sm text-muted">{t("subtitle")}</p>
        <div
          role="status"
          className={cn("mt-3 flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-medium", blocked ? "bg-warning-soft text-warning" : "bg-success-soft text-success")}
        >
          {blocked ? <AlertCircle className="size-5 shrink-0" aria-hidden /> : <CheckCircle2 className="size-5 shrink-0" aria-hidden />}
          {blocked ? t("blocked", { count: blocked }) : t("allDone")}
        </div>

        <ul className="mt-4 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {seats.map((s, i) => {
            const st = seatState(s, criteria);
            const bad = st === "partial" || st === "attendance";
            return (
              <li key={s.seatId} className={cn("flex items-center gap-3 px-3 py-2", bad && "bg-warning-soft/70")}>
                <span className="nums w-7 shrink-0 text-center text-sm text-muted">{s.seatNumber}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold [overflow-wrap:anywhere]">{s.name}</p>
                  <p className={cn("flex items-center gap-1 text-xs", bad ? "font-semibold text-warning" : st === "absent" ? "text-muted" : "text-success")}>
                    {st === "absent" && <UserX className="size-3.5" aria-hidden />}
                    {st === "complete" && <CheckCircle2 className="size-3.5" aria-hidden />}
                    {bad && <AlertCircle className="size-3.5" aria-hidden />}
                    {st === "absent" ? t("absent") : st === "complete" ? t("ok") : st === "attendance" ? t("attendanceMissing") : `${t("missing")}: ${missingMarks(s, criteria)}`}
                  </p>
                </div>
                {st !== "absent" && st !== "attendance" && (
                  <span className="nums shrink-0 text-right text-base font-semibold">
                    {fmt(seatTotal(s, criteria))}
                    <span className="block text-xs font-normal text-muted">/ {fmt(maxTotal(criteria))}</span>
                  </span>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => onFix(i)}
                    className={cn("press min-h-11 min-w-14 rounded-xl px-3 text-sm font-semibold", bad ? "bg-warning text-white" : "text-primary")}
                  >
                    {t("fix")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {!readOnly && (
        <div className="glass border-t border-border px-4 pb-safe pt-3">
          <p className="nums mb-2 text-center text-xs text-muted">
            {t("grandTotal", { count: marked })} · {t("next")}
          </p>
          <Button size="lg" className="h-14 w-full rounded-2xl text-lg" disabled={blocked > 0 || seats.length === 0} onClick={onSubmit}>
            {t("submit")}
          </Button>
        </div>
      )}
    </div>
  );
}
