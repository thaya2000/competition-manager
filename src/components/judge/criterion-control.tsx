"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Minus, Plus } from "lucide-react";
import { round4 } from "@/domain";
import { cn } from "@/lib/utils";
import { haptic } from "./haptics";
import type { JudgeCriterion } from "./types";

export function snap(v: number, c: Pick<JudgeCriterion, "max" | "step">) {
  const step = c.step > 0 ? c.step : 1;
  return round4(Math.min(c.max, Math.max(0, Math.round(v / step) * step)));
}

export function fmt(n: number) {
  return Number.isInteger(n) ? String(n) : String(round4(n));
}

/** Large +/- stepper (press-and-hold repeats) plus a slider; both snap to the criterion step. */
export function CriterionControl({
  criterion,
  value,
  onChange,
  disabled,
}: {
  criterion: JudgeCriterion;
  value: number | undefined;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("judge.marking");
  const { max, step, name, description } = criterion;
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  });

  const apply = (dir: 1 | -1) => {
    const cur = valueRef.current;
    const next = cur === undefined ? (dir > 0 ? snap(step, criterion) : 0) : snap(cur + dir * step, criterion);
    if (next === cur) return false;
    valueRef.current = next;
    onChange(next);
    if (next === max) haptic("tick");
    return true;
  };

  const pct = max > 0 && value !== undefined ? (value / max) * 100 : 0;
  const btn =
    "press flex size-14 shrink-0 items-center justify-center rounded-2xl border border-border bg-card shadow-sm disabled:opacity-40 [@media(hover:hover)]:hover:bg-primary-soft";

  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-semibold">{name}</p>
          {description && <p className="text-xs text-muted">{description}</p>}
        </div>
        <p className="nums shrink-0 text-xs text-muted">{t("max", { max: fmt(max) })}</p>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <StepButton className={btn} disabled={disabled} label={t("decrease", { name })} onStep={() => apply(-1)}>
          <Minus className="size-6" aria-hidden />
        </StepButton>
        <output
          aria-live="polite"
          className={cn("nums min-w-0 flex-1 text-center text-5xl font-semibold leading-none", value === undefined && "text-2xl text-muted")}
        >
          {value === undefined ? t("notMarked") : fmt(value)}
        </output>
        <StepButton className={btn} disabled={disabled} label={t("increase", { name })} onStep={() => apply(1)}>
          <Plus className="size-6" aria-hidden />
        </StepButton>
      </div>

      <input
        type="range"
        data-no-swipe
        aria-label={name}
        min={0}
        max={max}
        step={step}
        value={value ?? 0}
        disabled={disabled}
        onChange={(e) => {
          const next = snap(Number(e.target.value), criterion);
          if (next !== value) {
            onChange(next);
            if (next === max) haptic("tick");
          }
        }}
        style={{
          backgroundImage: `linear-gradient(to right, var(--primary) ${pct}%, var(--border) ${pct}%)`,
          backgroundSize: "100% 8px",
          backgroundRepeat: "no-repeat",
          backgroundPosition: "center",
          opacity: value === undefined ? 0.6 : 1,
        }}
        className="mt-3 h-11 w-full touch-pan-y appearance-none rounded-full bg-transparent disabled:opacity-40 [&::-moz-range-thumb]:size-8 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-primary [&::-moz-range-track]:h-2 [&::-moz-range-track]:bg-transparent [&::-webkit-slider-runnable-track]:h-2 [&::-webkit-slider-runnable-track]:bg-transparent [&::-webkit-slider-thumb]:-mt-3 [&::-webkit-slider-thumb]:size-8 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:shadow-md"
      />
    </div>
  );
}

/** Press-and-hold repeats while held; keyboard activation steps once. */
function StepButton({ onStep, disabled, label, className, children }: { onStep: () => boolean; disabled?: boolean; label: string; className: string; children: React.ReactNode }) {
  const timers = useRef<{ t?: ReturnType<typeof setTimeout>; i?: ReturnType<typeof setInterval> }>({});
  useEffect(() => {
    const tm = timers.current;
    return () => {
      clearTimeout(tm.t);
      clearInterval(tm.i);
    };
  }, []);
  return (
    <button
      type="button"
      className={className}
      disabled={disabled}
      aria-label={label}
      onPointerDown={(e) => {
        if (e.button > 0) return;
        clearTimeout(timers.current.t);
        clearInterval(timers.current.i);
        onStep();
        timers.current.t = setTimeout(() => {
          timers.current.i = setInterval(() => {
            if (!onStep()) clearInterval(timers.current.i);
          }, 90);
        }, 380);
      }}
      onPointerUp={() => { clearTimeout(timers.current.t); clearInterval(timers.current.i); }}
      onPointerLeave={() => { clearTimeout(timers.current.t); clearInterval(timers.current.i); }}
      onPointerCancel={() => { clearTimeout(timers.current.t); clearInterval(timers.current.i); }}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        if (e.detail === 0) onStep();
      }}
    >
      {children}
    </button>
  );
}
