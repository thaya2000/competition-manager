"use client";

import { Check, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * USAGE:
 *   <Stepper steps={[{ key: "person", label: t("person"), icon: User }, ...]} current={1} onStepClick={(i) => setStep(i)} />
 * `current` is the zero-based active index. Completed steps are clickable when onStepClick is given.
 * Equal columns joined by a track; on phones the names give way to one "Step n of N" line.
 */
export function Stepper({
  steps, current, onStepClick, className,
}: {
  steps: { key: string; label: string; icon?: LucideIcon }[];
  current: number;
  onStepClick?: (index: number) => void;
  className?: string;
}) {
  const t = useTranslations("ui");
  const total = steps.length;
  return (
    <nav aria-label={t("stepper.label")} className={cn("mac-pane mac-stepper", className)}>
      <ol className="flex items-start">
        {steps.map((s, i) => {
          const done = i < current;
          const active = i === current;
          const Icon = done ? Check : s.icon;
          const inner = (
            <>
              <span className="mac-dot nums" data-state={done ? "done" : active ? "active" : "next"}>
                {Icon ? <Icon className="size-5" aria-hidden /> : i + 1}
              </span>
              <span className={cn("hidden text-center text-sm leading-snug sm:block", active ? "font-semibold text-primary" : done ? "font-medium" : "text-muted")}>{s.label}</span>
              <span className="sr-only sm:hidden">{s.label}</span>
              <span className="sr-only">{done ? t("stepper.done") : active ? t("stepper.current") : t("stepper.upcoming")}</span>
            </>
          );
          const column = "relative flex w-full flex-col items-center gap-2";
          return (
            <li key={s.key} className="relative flex min-w-0 flex-1 basis-0 justify-center" aria-current={active ? "step" : undefined}>
              {i > 0 && <span aria-hidden className="mac-track" data-filled={i <= current} />}
              {onStepClick && done ? (
                <button type="button" onClick={() => onStepClick(i)} className={cn("press min-h-11 rounded-[12px]", column)}>{inner}</button>
              ) : (
                <div className={column}>{inner}</div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-center text-sm sm:hidden" aria-hidden>
        <span className="nums text-muted">{t("stepper.stepOf", { current: current + 1, total })} · </span>
        <span className="font-semibold text-primary">{steps[current]?.label}</span>
      </p>
    </nav>
  );
}
