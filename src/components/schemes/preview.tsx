"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { schemeTotal } from "@/domain";

export type PreviewCriterion = { key: string; name: string; nameTa: string; description: string; maxMarks: number; step: number };

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));

function useLabel() {
  const locale = useLocale();
  const t = useTranslations("schemes.preview");
  return (c: PreviewCriterion) => (locale === "ta" && c.nameTa ? c.nameTa : c.name) || t("unnamed");
}

/** How the printed mark sheet will look: one row per criterion, one column per judge slot is added by the print center. */
export function PaperPreview({ criteria, title }: { criteria: PreviewCriterion[]; title: string }) {
  const t = useTranslations("schemes.preview");
  const label = useLabel();
  const total = schemeTotal(criteria);
  return (
    <div className="w-full rounded-[8px] border border-border bg-white p-2 text-[#111]" aria-label={t("paper")}>
      <p className="text-center text-sm font-semibold uppercase tracking-wide">{t("sheetTitle")}</p>
      <p className="mt-0.5 text-center text-xs text-[#555]">{title}</p>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
        {(["competition", "round", "judge", "seat"] as const).map((k) => (
          <div key={k} className="flex items-end gap-2">
            <dt className="shrink-0 text-[#555]">{t(k)}</dt>
            <dd className="h-4 flex-1 border-b border-[#999]" />
          </div>
        ))}
      </dl>
      <div className="overflow-x-auto"><table className="nums mt-3 w-full border-collapse text-[10.5px] leading-tight">
        <thead>
          <tr className="bg-[#f2f2f2] text-left">
            <th className="border border-[#999] px-1 py-1 font-semibold">{t("index")}</th>
            <th className="border border-[#999] px-1 py-1 font-semibold">{t("participant")}</th>
            {criteria.map((c) => (
              <th key={c.key} className="border border-[#999] px-1 py-1 align-bottom font-semibold">
                <span className="block">{label(c)}</span>
                <span className="block font-normal text-[#555]">/ {fmt(c.maxMarks)}</span>
              </th>
            ))}
            <th className="border border-[#999] px-1 py-1 align-bottom font-semibold">
              <span className="block">{t("total")}</span>
              <span className="block font-normal text-[#555]">/ {fmt(total)}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {[0, 1, 2].map((r) => (
            <tr key={r}>
              <td className="h-7 border border-[#999]" />
              <td className="min-w-10 border border-[#999]" />
              {criteria.map((c) => <td key={c.key} className="border border-[#999]" />)}
              <td className="border border-[#999]" />
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  );
}

/** The judge phone screen with working steppers (local state only). */
export function PhonePreview({ criteria }: { criteria: PreviewCriterion[] }) {
  const t = useTranslations("schemes.preview");
  const label = useLabel();
  const [values, setValues] = useState<Record<string, number>>({});
  const get = (c: PreviewCriterion) => Math.min(values[c.key] ?? 0, c.maxMarks);
  const bump = (c: PreviewCriterion, dir: 1 | -1) => {
    const step = c.step > 0 ? c.step : 1;
    const next = Math.round((get(c) + dir * step) * 100) / 100;
    setValues((v) => ({ ...v, [c.key]: Math.max(0, Math.min(c.maxMarks, next)) }));
  };
  const total = criteria.reduce((a, c) => a + Math.round(get(c) * 100), 0) / 100;
  return (
    <div className="rounded-[12px] border border-border bg-background p-2" aria-label={t("phone")}>
      <div className="flex items-baseline justify-between gap-2 px-1 pb-2">
        <p className="nums text-sm font-semibold">{t("seat")} 1</p>
        <p className="text-xs text-muted">{t("sample")}</p>
      </div>
      <ul className="max-h-[min(20rem,45dvh)] space-y-1 overflow-y-auto">
        {criteria.map((c) => (
          <li key={c.key} className="flex items-center gap-2 rounded-[10px] bg-card py-1 pl-3 pr-1 shadow-sm">
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-medium leading-snug">{label(c)}</p>
              <p className="text-xs text-muted">{t("outOf", { max: fmt(c.maxMarks) })}</p>
            </div>
            <button type="button" onClick={() => bump(c, -1)} disabled={get(c) <= 0} aria-label={t("decrease", { name: label(c) })}
              className="press flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-background disabled:opacity-40">
              <Minus className="size-4" aria-hidden />
            </button>
            <span className={cn("nums w-9 shrink-0 text-center text-lg font-semibold", get(c) === 0 && "text-muted")}>{fmt(get(c))}</span>
            <button type="button" onClick={() => bump(c, 1)} disabled={get(c) >= c.maxMarks} aria-label={t("increase", { name: label(c) })}
              className="press flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-fg disabled:opacity-40">
              <Plus className="size-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-center justify-between rounded-[10px] bg-primary-soft px-3 py-2 text-sm">
        <span className="font-medium">{t("total")}</span>
        <span className="nums font-semibold">{fmt(total)} / {fmt(schemeTotal(criteria))}</span>
      </div>
    </div>
  );
}
