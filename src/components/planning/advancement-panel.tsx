"use client";

import { Info, Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { computeAdvancement, heatLabel } from "@/domain";
import { Pill } from "@/components/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { heatsAllLocked } from "@/domain/planning";
import type { HeatBlock } from "@/lib/api/planning-types";
import { ConfirmAdvancement } from "./confirm-advancement";

/** Shown once a competition has heats. Proposal is only actionable after every heat is locked. */
export function AdvancementPanel({
  competitionId,
  heats,
  defaultAdvance,
  finalStatus,
  canConfirm,
}: {
  competitionId: string;
  heats: HeatBlock[];
  defaultAdvance: number;
  finalStatus: string | null;
  canConfirm: boolean;
}) {
  const t = useTranslations("planning.advancement");
  const locked = heatsAllLocked(heats);
  const finalSeated = finalStatus !== null && finalStatus !== "DRAFT";
  const result = computeAdvancement(
    heats.map((h) => ({
      heat: h.roundId,
      advanceCount: h.advanceCount ?? undefined,
      entries: h.entries.map((e) => ({ id: e.seatId, score: e.score, present: e.present })),
    })),
    defaultAdvance,
  );
  const advancing = new Set(result.advancing.map((a) => a.id));
  const letterOf = new Map(heats.map((h, i) => [h.roundId, heatLabel(i)]));

  return (
    <Card className="mt-8">
      <CardHeader>
        <div>
          <CardTitle className="text-xl">{t("title")}</CardTitle>
          <CardDescription>{locked ? t("proposalDesc") : t("waiting")}</CardDescription>
        </div>
        {finalStatus && <Pill tone={finalSeated ? "info" : "success"}>{finalSeated ? t("finalSeated") : t("finalCreated")}</Pill>}
      </CardHeader>
      <CardContent className="space-y-5">
        {!locked && (
          <div className="flex items-start gap-3 rounded-[12px] border border-border bg-background px-4 py-3 text-sm">
            <Lock className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
            <div>
              <p className="font-medium">{t("lockedCount", { done: heats.filter((h) => h.status === "LOCKED" || h.status === "PUBLISHED").length, total: heats.length })}</p>
              <p className="text-muted">{t("waitingHelp")}</p>
            </div>
          </div>
        )}

        {locked && result.notices.length > 0 && (
          <ul className="space-y-2" aria-label={t("ties")}>
            {result.notices.map((n) => (
              <li key={n.heat} className="flex items-start gap-3 rounded-[12px] border border-info/30 bg-info-soft px-4 py-3 text-sm">
                <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
                <span>{t("tie", { heat: letterOf.get(n.heat) ?? "", actual: n.actual, advance: n.advanceCount, score: n.score.toFixed(2) })}</span>
              </li>
            ))}
          </ul>
        )}

        {locked && (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {heats.map((h, i) => {
              const ranked = h.entries
                .slice()
                .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.indexSeq - b.indexSeq);
              return (
                <section key={h.roundId} aria-label={t("heatName", { letter: heatLabel(i) })} className="rounded-[12px] border border-border">
                  <h3 className="flex items-baseline justify-between border-b border-border px-4 py-3 text-base font-semibold">
                    {t("heatName", { letter: heatLabel(i) })}
                    <span className="nums text-xs font-normal text-muted">{t("advanceN", { count: h.advanceCount ?? defaultAdvance })}</span>
                  </h3>
                  <ol className="divide-y divide-border">
                    {ranked.map((e) => {
                      const adv = advancing.has(e.seatId);
                      return (
                        <li key={e.seatId} className={cn("flex min-h-11 items-center gap-3 px-4 py-2 text-sm", adv && "bg-success-soft/60")}>
                          <span className="min-w-0 flex-1">
                            <span className="block break-words font-medium">{e.name}</span>
                            <span className="block break-words text-xs text-muted"><span className="nums">{e.indexNumber}</span> · {e.school}</span>
                          </span>
                          <span className="nums w-14 text-right font-semibold">{!e.present ? "–" : e.score === null ? "–" : e.score.toFixed(2)}</span>
                          <span className="w-24 text-right">
                            {!e.present ? <Pill tone="neutral">{t("absent")}</Pill> : adv ? <Pill tone="success">{t("advances")}</Pill> : null}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              );
            })}
          </div>
        )}

        {locked && (
          <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-muted">
              <p className="font-medium text-foreground">{t("summary", { count: result.advancing.length })}</p>
              <p>{finalSeated ? t("finalSeatedHelp") : t("freshNote")}</p>
            </div>
            {canConfirm && (
              <ConfirmAdvancement competitionId={competitionId} redo={finalStatus !== null} disabled={finalSeated || result.advancing.length === 0} />
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
