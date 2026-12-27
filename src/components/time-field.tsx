"use client";

import { Minus, Plus, User, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export const DEFAULT_MINUTES = 120;
const DEFAULT_PER_CHILD = 3;
const PRESETS = { whole: [30, 60, 90, 120, 180], each: [2, 3, 5, 10] };
const MAX = 480;

export function useDuration() {
  const t = useTranslations("common.duration");
  return (minutes: number) => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h && m ? t("hm", { h, m }) : h ? t("h", { h }) : t("m", { m });
  };
}

/** How long an event takes: − value +, per child or for the whole round, with common lengths one tap away. */
export function TimeField({ minutes, perChild, label, presets, onChange }: {
  minutes: number; perChild: boolean; label: string; presets?: boolean; onChange: (minutes: number, perChild: boolean) => void;
}) {
  const t = useTranslations("timetable.times");
  const length = useDuration();
  const step = perChild ? 1 : 15;
  const clamp = (n: number) => Math.min(MAX, Math.max(1, n));
  const nudge = (by: number) => onChange(clamp(by < 0 ? Math.ceil(minutes / step) * step - step || 1 : Math.floor(minutes / step) * step + step), perChild);
  const round = "press grid size-11 shrink-0 place-items-center rounded-full text-primary disabled:opacity-30 [@media(hover:hover)]:hover:bg-primary-soft";
  const mode = (value: boolean, Icon: typeof User, text: string) => (
    <button type="button" aria-pressed={perChild === value} onClick={() => perChild !== value && onChange(value ? DEFAULT_PER_CHILD : DEFAULT_MINUTES, value)}
      className={cn("press flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold", perChild === value ? "bg-card text-primary shadow-sm" : "text-muted")}>
      <Icon className="size-3.5" aria-hidden />{text}
    </button>
  );
  return (
    <div role="group" aria-label={label} className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-full border border-border bg-card p-0.5 shadow-sm">
          <button type="button" className={round} aria-label={t("less")} disabled={minutes <= 1} onClick={() => nudge(-1)}><Minus className="size-4" aria-hidden /></button>
          <span className="nums min-w-24 text-center text-base font-bold" aria-live="polite">{length(minutes)}</span>
          <button type="button" className={round} aria-label={t("more")} disabled={minutes >= MAX} onClick={() => nudge(1)}><Plus className="size-4" aria-hidden /></button>
        </div>
        <div className="flex items-center rounded-full bg-background p-0.5">
          {mode(false, Users, t("whole"))}
          {mode(true, User, t("perChild"))}
        </div>
      </div>
      {presets && (
        <div className="flex flex-wrap gap-1.5">
          {PRESETS[perChild ? "each" : "whole"].map((n) => (
            <button key={n} type="button" aria-pressed={minutes === n} onClick={() => onChange(n, perChild)}
              className={cn("press nums min-h-11 rounded-full border px-3.5 text-sm font-semibold", minutes === n ? "border-primary bg-primary-soft text-primary" : "border-border bg-card")}>
              {length(n)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
