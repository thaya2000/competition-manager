"use client";

import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ProgressRing, type RingTone } from "./progress-ring";
import type { DashboardSnapshot } from "@/server/queries/dashboard";

const STEPS = ["registration", "planning", "marking", "results", "certificates"] as const;

/** Registration to Certificates. The first unfinished step is "in progress"; later ones are "up next". Status is always text. */
export function PipelineStrip({ pipeline }: { pipeline: DashboardSnapshot["pipeline"] }) {
  const t = useTranslations("dashboard.pipeline");
  const firstOpen = STEPS.findIndex((s) => pipeline[s].total === 0 || pipeline[s].done < pipeline[s].total);
  return (
    <section aria-label={t("title")}>
      <Card className="overflow-hidden">
        <ol tabIndex={0} aria-label={t("title")} className="focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary -mb-px flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain xl:grid xl:grid-cols-5 xl:overflow-visible [scrollbar-width:none]">
          {STEPS.map((s, i) => {
            const { done, total } = pipeline[s];
            const pct = total === 0 ? 0 : (done / total) * 100;
            const complete = total > 0 && done >= total;
            const state = complete ? "complete" : total === 0 && i !== firstOpen ? "notStarted" : i === firstOpen ? "inProgress" : done > 0 ? "inProgress" : "upcoming";
            const tone: RingTone = complete ? "success" : state === "inProgress" ? "primary" : "muted";
            return (
              <li
                key={s}
                aria-current={i === firstOpen ? "step" : undefined}
                className={cn("flex min-w-[17rem] shrink-0 snap-start items-center gap-4 px-5 py-4 xl:min-w-0 xl:flex-col xl:items-start xl:gap-3 xl:px-5", i > 0 && "border-l border-border", i === firstOpen && "bg-primary-soft/50")}
              >
                <ProgressRing pct={pct} tone={tone} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{t(s)}</p>
                  <p className="nums text-sm text-muted">{t(`${s}Count`, { done, total })}</p>
                  <p className={cn("mt-1 inline-flex items-center gap-1 text-xs font-medium", complete ? "text-success" : state === "inProgress" ? "text-primary" : "text-muted")}>
                    {complete && <Check className="size-3" aria-hidden />}
                    {t(state)}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </Card>
    </section>
  );
}
