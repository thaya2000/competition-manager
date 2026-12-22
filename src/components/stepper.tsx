"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * USAGE:
 *   <Stepper steps={[{ key: "person", label: t("person") }, ...]} current={1} onStepClick={(i) => setStep(i)} />
 * `current` is the zero-based active index. Completed steps are clickable when onStepClick is given.
 * Horizontal with labels from sm up; on phones it shows a compact "Step n of N" + bar (labels never truncated).
 */
export function Stepper({
  steps, current, onStepClick, className,
}: {
  steps: { key: string; label: string; description?: string }[];
  current: number;
  onStepClick?: (index: number) => void;
  className?: string;
}) {
  const t = useTranslations("ui");
  const total = steps.length;
  return (
    <nav aria-label={t("stepper.label")} className={className}>
      <div className="sm:hidden">
        <p className="text-sm font-medium">
          <span className="nums">{t("stepper.stepOf", { current: current + 1, total })}</span>
          <span className="text-muted"> · {steps[current]?.label}</span>
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border" aria-hidden>
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${((current + 1) / total) * 100}%` }} />
        </div>
      </div>
      <ol className="hidden items-start sm:flex">
        {steps.map((s, i) => {
          const done = i < current;
          const active = i === current;
          const clickable = !!onStepClick && done;
          const inner = (
            <>
              <span
                className={cn(
                  "nums flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold transition-colors",
                  done && "border-primary bg-primary text-primary-fg",
                  active && "border-primary bg-primary-soft text-primary",
                  !done && !active && "border-border bg-card text-muted",
                )}
              >
                {done ? <Check className="size-4" aria-hidden /> : i + 1}
              </span>
              <span className="min-w-0 text-left">
                <span className={cn("block text-sm font-medium", !active && !done && "text-muted")}>{s.label}</span>
                {s.description && <span className="block text-xs text-muted">{s.description}</span>}
                <span className="sr-only">{done ? t("stepper.done") : active ? t("stepper.current") : t("stepper.upcoming")}</span>
              </span>
            </>
          );
          return (
            <li key={s.key} className="flex min-w-0 flex-auto items-start last:flex-none" aria-current={active ? "step" : undefined}>
              {clickable ? (
                <button type="button" onClick={() => onStepClick(i)} className="press flex min-h-11 items-start gap-2 rounded-[8px] text-left">{inner}</button>
              ) : (
                <div className="flex min-h-11 items-start gap-2">{inner}</div>
              )}
              {i < total - 1 && <span aria-hidden className={cn("mx-3 mt-4 h-px min-w-6 flex-1", done ? "bg-primary" : "bg-border")} />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
