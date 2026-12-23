"use client";

import { Check, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * USAGE:
 *   <Stepper steps={[{ key: "person", label: t("person"), icon: User, hint: t("personHint") }, ...]} current={1} />
 * `current` is the zero-based active index. Completed steps are clickable when onStepClick is given.
 * Says only where you are, what to do and what comes next; the segments show how far along.
 */
export function Stepper({
  steps, current, onStepClick, className,
}: {
  steps: { key: string; label: string; icon?: LucideIcon; hint?: string }[];
  current: number;
  onStepClick?: (index: number) => void;
  className?: string;
}) {
  const t = useTranslations("ui");
  const total = steps.length;
  const step = steps[current];
  const next = steps[current + 1];
  const Icon = step?.icon ?? Check;
  return (
    <nav aria-label={t("stepper.label")} className={cn("mac-pane mac-stepper", className)}>
      <div className="flex items-center gap-3" aria-current="step">
        <span key={step?.key} className="mac-dot" aria-hidden><Icon className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold leading-snug">{step?.label}</p>
          {step?.hint && <p className="text-sm text-muted">{step.hint}</p>}
        </div>
        <div className="shrink-0 text-right text-xs text-muted">
          <p className="nums font-semibold text-primary">{t("stepper.stepOf", { current: current + 1, total })}</p>
          {next && <p className="hidden sm:block">{t("stepper.next", { name: next.label })}</p>}
        </div>
      </div>
      <ol className="mt-3 flex gap-1.5">
        {steps.map((s, i) => {
          const done = i < current;
          const bar = <span className="mac-bit" data-state={done ? "done" : i === current ? "active" : "next"} />;
          const state = <span className="sr-only">{s.label} · {done ? t("stepper.done") : i === current ? t("stepper.current") : t("stepper.upcoming")}</span>;
          return (
            <li key={s.key} className="flex-1">
              {onStepClick && done ? (
                <button type="button" onClick={() => onStepClick(i)} className="press flex min-h-11 w-full items-center">{bar}{state}</button>
              ) : (
                <>{bar}{state}</>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
