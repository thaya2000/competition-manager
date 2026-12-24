"use client";

import { useTranslations } from "next-intl";
import { Minus, Plus } from "lucide-react";
import { InfoHint } from "@/components/ui/info-hint";
import { ageProblem, toSingle, type AgeMode, type AgeRange } from "@/domain/age-range";

/** "Ages 10 to 14", "Age 7" or "Age 9 and under", in the current language. Empty when no age is set. */
export function useAgeLabel() {
  const t = useTranslations("setup.categories");
  return ({ from, to }: AgeRange) => {
    if (from !== null && to !== null && from !== to) return t("ageRange", { from, to });
    if (from !== null) return t("ageOne", { age: from });
    return to !== null ? t("ageUpTo", { age: to }) : "";
  };
}

const step = "press inline-flex size-11 shrink-0 items-center justify-center rounded-full text-primary disabled:opacity-40 [@media(hover:hover)]:hover:bg-primary-soft";

function Stepper({ id, label, hideLabel, value, start, onChange }: { id: string; label: string; hideLabel?: boolean; value: number | null; start: number; onChange: (v: number | null) => void }) {
  const t = useTranslations("setup.categories");
  const clamp = (n: number) => Math.min(99, Math.max(1, n));
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "mb-1 block text-sm text-muted"}>{label}</label>
      <div className="flex items-center rounded-full border border-border bg-card shadow-sm focus-within:ring-2 focus-within:ring-primary">
        <button type="button" className={step} disabled={value !== null && value <= 1} onClick={() => onChange(clamp((value ?? start + 1) - 1))} aria-label={`${t("ageLess")}: ${label}`}><Minus className="size-4" /></button>
        <input id={id} inputMode="numeric" value={value ?? ""} placeholder="?" onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, "").slice(0, 2)); onChange(n || null); }} className="nums h-11 w-full min-w-0 bg-transparent text-center text-lg font-semibold !outline-none" />
        <button type="button" className={step} disabled={value !== null && value >= 99} onClick={() => onChange(clamp((value ?? start - 1) + 1))} aria-label={`${t("ageMore")}: ${label}`}><Plus className="size-4" /></button>
      </div>
    </div>
  );
}

/** A two-position switch: the chosen side lifts out of the track. */
function ModeSwitch({ mode, onChange }: { mode: AgeMode; onChange: (m: AgeMode) => void }) {
  const t = useTranslations("setup.categories");
  return (
    <div className="grid grid-cols-2 gap-1 rounded-full bg-primary-soft p-1 shadow-[inset_0_1px_3px_rgb(0_0_0/0.08)]">
      {(["single", "range"] as const).map((m) => (
        <label key={m} className={`press flex min-h-11 cursor-pointer items-center justify-center rounded-full px-3 text-sm font-semibold transition-[background-color,box-shadow,color] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary ${mode === m ? "bg-card text-primary shadow-[var(--shadow-md)]" : "text-muted"}`}>
          <input type="radio" name="cat-age-mode" className="sr-only" checked={mode === m} onChange={() => onChange(m)} />
          {t(m === "single" ? "ageSingle" : "ageSpan")}
        </label>
      ))}
    </div>
  );
}

export function AgeField({ value, mode, note, onChange, onMode }: { value: AgeRange; mode: AgeMode; note: string; onChange: (v: AgeRange) => void; onMode: (m: AgeMode) => void }) {
  const t = useTranslations("setup.categories");
  const label = useAgeLabel()(value);
  const problem = ageProblem(mode, value);
  return (
    <fieldset>
      <legend className="sr-only">{t("age")}</legend>
      <div className="mb-2 flex min-h-6 items-center gap-1.5">
        <span aria-hidden className="text-sm font-medium">{t("age")}</span>
        <InfoHint>{t("ageHint")}</InfoHint>
      </div>
      <ModeSwitch mode={mode} onChange={(m) => { onMode(m); if (m === "single") onChange(toSingle(value)); }} />
      <div className={`mt-3 grid gap-3 ${mode === "single" ? "mx-auto max-w-48 grid-cols-1" : "grid-cols-2"}`}>
        <Stepper id="cat-age-from" label={mode === "single" ? t("age") : t("ageFrom")} hideLabel={mode === "single"} value={value.from} start={value.to ?? 5} onChange={(from) => onChange({ ...value, from })} />
        {mode === "range" && <Stepper id="cat-age-to" label={t("ageTo")} value={value.to} start={value.from ?? 10} onChange={(to) => onChange({ ...value, to })} />}
      </div>
      <p aria-live="polite" className={`mt-2 text-center text-sm empty:hidden ${problem ? "text-danger" : "text-muted"}`}>
        {problem ? t(problem === "needsTo" ? "ageNeedsTo" : "ageOrder") : label ? <span className="inline-block rounded-full bg-primary-soft px-3 py-1 font-semibold text-primary">{label}</span> : note ? t("ageNote", { note }) : null}
      </p>
    </fieldset>
  );
}
