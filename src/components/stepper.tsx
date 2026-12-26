"use client";

import { Check, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * USAGE: <Stepper steps={[{ key: "person", label: t("person"), icon: User }, ...]} current={1} />
 * A journey: each step is a stop on a winding path, and the path travelled turns solid.
 * `current` is the zero-based active index. On phones only the current stop is named, under the path.
 */
export function Stepper({
  steps, current, onStepClick, className, compact,
}: {
  /** One slim row, for pages that should fit on one screen. */
  compact?: boolean;
  steps: { key: string; label: string; icon?: LucideIcon }[];
  current: number;
  /** Makes finished stops buttons that lead back to them. */
  onStepClick?: (index: number) => void;
  className?: string;
}) {
  const t = useTranslations("ui");
  const total = steps.length;
  // A 1000 x 112 drawing stretched to the width; stops alternate high and low.
  const x = (i: number) => ((i + 0.5) / total) * 1000;
  const y = (i: number) => (i % 2 ? 28 : 52);
  const leg = (i: number) => {
    const mid = (x(i) + x(i + 1)) / 2;
    return `M${x(i)} ${y(i)}C${mid} ${y(i)} ${mid} ${y(i + 1)} ${x(i + 1)} ${y(i + 1)}`;
  };
  if (compact)
    return (
      <nav aria-label={t("stepper.label")} className={className}>
        <ol className="flex items-center gap-1.5 rounded-full border border-border/60 bg-card p-1.5 shadow-[var(--shadow-md)] sm:gap-2">
          {steps.map((s, i) => {
            const done = i < current;
            const active = i === current;
            return (
              <li key={s.key} aria-current={active ? "step" : undefined} className="flex flex-1 items-center gap-1.5 last:flex-none sm:gap-2">
                <span className={cn("flex h-9 items-center gap-2 whitespace-nowrap rounded-full pl-1 pr-1 text-sm sm:pr-3", active ? "bg-gradient-to-br from-[#6d75f6] to-[#4338ca] font-semibold text-white shadow-md" : done ? "font-medium text-primary" : "text-muted")}>
                  <span aria-hidden className={cn("nums flex size-7 items-center justify-center rounded-full text-xs font-bold", active ? "bg-white text-[#4338ca]" : done ? "bg-primary-soft text-primary" : "border border-border bg-background")}>
                    {done ? <Check className="size-4" /> : i + 1}
                  </span>
                  <span className={active ? "pr-2 sm:pr-0" : "sr-only sm:not-sr-only"}>{s.label}</span>
                  <span className="sr-only">{done ? t("stepper.done") : active ? t("stepper.current") : t("stepper.upcoming")}</span>
                </span>
                {i < total - 1 && <span aria-hidden className={cn("h-0.5 min-w-2 flex-1 rounded-full", done ? "bg-primary" : "bg-border")} />}
              </li>
            );
          })}
        </ol>
      </nav>
    );
  return (
    <nav aria-label={t("stepper.label")} className={className}>
      <div className="relative h-24 sm:h-32">
        <svg className="absolute inset-x-0 top-0 h-28 w-full" viewBox="0 0 1000 112" preserveAspectRatio="none" aria-hidden>
          {steps.slice(1).map((s, i) => <path key={s.key} d={leg(i)} className="mac-trail" data-done={i < current} />)}
        </svg>
        <ol>
          {steps.map((s, i) => {
            const done = i < current;
            const active = i === current;
            const Icon = done ? Check : s.icon;
            return (
              <li key={s.key} aria-current={active ? "step" : undefined} className="absolute flex w-28 -translate-x-1/2 flex-col items-center" style={{ left: `${x(i) / 10}%`, top: y(i) - 26 }}>
                {done && onStepClick ? (
                  <button type="button" onClick={() => onStepClick(i)} aria-label={s.label} className="press rounded-full">
                    <span className="mac-stop nums" data-state={done ? "done" : active ? "active" : "next"}>
                  {Icon ? <Icon className="size-5" aria-hidden /> : i + 1}
                </span>
                  </button>
                ) : (
                    <span className="mac-stop nums" data-state={done ? "done" : active ? "active" : "next"}>
                  {Icon ? <Icon className="size-5" aria-hidden /> : i + 1}
                </span>
                )}
                <span className={`mt-4 hidden text-center text-sm leading-tight sm:block ${active ? "font-bold text-[var(--gold-ink)]" : "text-muted"}`}>{s.label}</span>
                <span className="sr-only sm:hidden">{s.label}</span>
                <span className="sr-only">{done ? t("stepper.done") : active ? t("stepper.current") : t("stepper.upcoming")}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="text-center text-sm sm:hidden" aria-hidden>
        <span className="nums text-muted">{t("stepper.stepOf", { current: current + 1, total })}, </span>
        <span className="font-semibold text-[var(--gold-ink)]">{steps[current]?.label}</span>
      </p>
    </nav>
  );
}
