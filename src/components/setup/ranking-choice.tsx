"use client";

import { useTranslations } from "next-intl";
import { Check } from "lucide-react";

/** The places each rule gives when two people tie for first. */
const PLACES = { STANDARD: [1, 1, 3], DENSE: [1, 1, 2] } as const;
type Mode = keyof typeof PLACES;

/** Asks the tie rule as a question, answered by picking a picture of the result. */
export function RankingChoice({ value, onChange }: { value: Mode; onChange: (v: Mode) => void }) {
  const t = useTranslations("setup.settings");
  return (
    <fieldset>
      <legend className="mb-2 text-base font-semibold">{t("rankingMode")}</legend>
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(PLACES) as Mode[]).map((m) => (
          <label key={m} className="press relative flex cursor-pointer flex-col items-center gap-3 rounded-[16px] border-2 border-border bg-card px-2 py-4 text-center has-[:checked]:border-primary has-[:checked]:bg-primary-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary">
            <input type="radio" name="rankingMode" className="sr-only" checked={value === m} onChange={() => onChange(m)} />
            <span className="flex gap-1.5 sm:gap-3" aria-hidden>
              {PLACES[m].map((place, i) => (
                <span key={i} className="nums flex size-10 items-center justify-center rounded-full text-sm font-bold sm:size-14 sm:text-base" style={{ background: `color-mix(in oklab, var(--medal-${place}) 22%, var(--card))`, boxShadow: `inset 0 0 0 2px var(--medal-${place})` }}>
                  {t(`place.${place}`)}
                </span>
              ))}
            </span>
            <span className="text-sm font-semibold">{t(`ranking.${m}`)}</span>
            {value === m && <Check className="absolute right-2 top-2 size-4 text-primary" aria-hidden />}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
