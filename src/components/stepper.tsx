"use client";

import { useTranslations } from "next-intl";

/**
 * USAGE: <Stepper steps={[{ key: "person", label: t("person") }, ...]} current={1} />
 * `current` is the zero-based active index. One quiet line: where you are, what comes next, how far along.
 * It belongs above the page title.
 */
export function Stepper({ steps, current, className }: { steps: { key: string; label: string }[]; current: number; className?: string }) {
  const t = useTranslations("ui");
  const total = steps.length;
  const next = steps[current + 1];
  return (
    <nav aria-label={t("stepper.label")} className={className}>
      <div className="h-[3px] overflow-hidden rounded-full bg-muted/20" aria-hidden>
        <div className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${((current + 1) / total) * 100}%` }} />
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-3 text-sm text-muted">
        <p aria-current="step">
          <span className="nums font-semibold text-primary">{t("stepper.stepOf", { current: current + 1, total })}</span>
          <span className="text-foreground"> · {steps[current]?.label}</span>
        </p>
        {next && <p className="hidden sm:block">{t("stepper.next", { name: next.label })}</p>}
      </div>
    </nav>
  );
}
