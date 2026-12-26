"use client";

import { Check, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * USAGE: <Stepper steps={[{ key: "person", label: t("person"), icon: User }, ...]} current={1} />
 * A journey: each step is a stop on a winding path, and the path travelled turns solid.
 * `current` is the zero-based active index. On phones only the current stop is named, under the path.
 */
export function Stepper({
  steps, current, onStepClick, className,
}: {
  steps: { key: string; label: string; icon?: LucideIcon }[];
  current: number;
  /** Makes finished stops buttons that lead back to them. */
  onStepClick?: (index: number) => void;
  className?: string;
}) {
  const t = useTranslations("ui");
  const total = steps.length;
  // A 1000 x 144 drawing stretched to the width; the uneven heights make it read as a trail.
  const x = (i: number) => ((i + 0.5) / total) * 1000;
  const y = (i: number) => [62, 26, 76, 32, 66, 28][i % 6];
  const leg = (i: number) => {
    const mid = (x(i) + x(i + 1)) / 2;
    return `M${x(i)} ${y(i)}C${mid} ${y(i)} ${mid} ${y(i + 1)} ${x(i + 1)} ${y(i + 1)}`;
  };
  return (
    <nav aria-label={t("stepper.label")} className={className}>
      <div className="relative h-28 sm:h-[9.5rem]">
        <svg className="absolute inset-x-0 top-0 h-36 w-full" viewBox="0 0 1000 144" preserveAspectRatio="none" aria-hidden>
          {steps.slice(1).map((s, i) => <path key={s.key} d={leg(i)} className="mac-trail" data-done={i < current} data-next={i === current} />)}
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
