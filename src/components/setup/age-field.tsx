"use client";

import { useTranslations } from "next-intl";
import { Minus, Plus } from "lucide-react";
import { ageBackwards, type AgeRange } from "@/domain/age-range";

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

function Stepper({ id, label, value, start, onChange }: { id: string; label: string; value: number | null; start: number; onChange: (v: number | null) => void }) {
  const t = useTranslations("setup.categories");
  const clamp = (n: number) => Math.min(99, Math.max(1, n));
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm text-muted">{label}</label>
      <div className="flex items-center rounded-full border border-border bg-card shadow-sm focus-within:ring-2 focus-within:ring-primary">
        <button type="button" className={step} disabled={value !== null && value <= 1} onClick={() => onChange(clamp((value ?? start + 1) - 1))} aria-label={`${t("ageLess")}: ${label}`}><Minus className="size-4" /></button>
        <input id={id} inputMode="numeric" value={value ?? ""} placeholder="?" onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, "").slice(0, 2)); onChange(n || null); }} className="nums h-11 w-full min-w-0 bg-transparent text-center text-lg font-semibold outline-none" />
        <button type="button" className={step} disabled={value !== null && value >= 99} onClick={() => onChange(clamp((value ?? start - 1) + 1))} aria-label={`${t("ageMore")}: ${label}`}><Plus className="size-4" /></button>
      </div>
    </div>
  );
}

export function AgeField({ value, note, onChange }: { value: AgeRange; note: string; onChange: (v: AgeRange) => void }) {
  const t = useTranslations("setup.categories");
  const label = useAgeLabel()(value);
  const wrong = ageBackwards(value);
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{t("age")}</legend>
      <div className="grid grid-cols-2 gap-3">
        <Stepper id="cat-age-from" label={t("ageFrom")} value={value.from} start={value.to ?? 5} onChange={(from) => onChange({ ...value, from })} />
        <Stepper id="cat-age-to" label={t("ageTo")} value={value.to} start={value.from ?? 10} onChange={(to) => onChange({ ...value, to })} />
      </div>
      <p aria-live="polite" className={`mt-2 text-sm ${wrong ? "text-danger" : "text-muted"}`}>
        {wrong ? t("ageOrder") : label ? <span className="rounded-full bg-primary-soft px-3 py-1 font-semibold text-primary">{label}</span> : note ? t("ageNote", { note }) : t("ageHint")}
      </p>
    </fieldset>
  );
}
