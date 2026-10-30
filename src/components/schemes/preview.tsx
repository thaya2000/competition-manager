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
    <div className="mx-auto w-full max-w-[34rem] rounded-[4px] border border-border bg-white p-5 text-[#111] shadow-md" aria-label={t("paper")}>
      <p className="text-center text-sm font-semibold uppercase tracking-wide">{t("sheetTitle")}</p>
      <p className="mt-0.5 text-center text-xs text-[#555]">{title}</p>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        {(["competition", "round", "judge", "seat"] as const).map((k) => (
          <div key={k} className="flex items-end gap-2">
            <dt className="shrink-0 text-[#555]">{t(k)}</dt>
            <dd className="h-4 flex-1 border-b border-[#999]" />
          </div>
        ))}
      </dl>
      <div className="overflow-x-auto"><table className="nums mt-4 w-full border-collapse text-xs">
        <thead>
          <tr className="bg-[#f2f2f2] text-left">
            <th className="border border-[#999] px-2 py-1.5 font-semibold">{t("index")}</th>
            {criteria.map((c) => (
              <th key={c.key} className="border border-[#999] px-2 py-1.5 align-bottom font-semibold">
                <span className="block">{label(c)}</span>
                <span className="block font-normal text-[#555]">{t("outOf", { max: fmt(c.maxMarks) })}</span>
              </th>
            ))}
            <th className="border border-[#999] px-2 py-1.5 align-bottom font-semibold">
              <span className="block">{t("total")}</span>
              <span className="block font-normal text-[#555]">{t("outOf", { max: fmt(total) })}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {[0, 1, 2, 3].map((r) => (
            <tr key={r}>
              <td className="h-8 border border-[#999]" />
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
    <div className="mx-auto w-full max-w-[19rem] rounded-[36px] border-[6px] border-foreground/85 bg-background p-3 shadow-lg" aria-label={t("phone")}>
      <div className="mx-auto mb-2 h-1.5 w-16 rounded-full bg-foreground/20" aria-hidden />
      <div className="rounded-[12px] bg-card p-3 shadow-sm">
        <p className="text-xs text-muted">{t("sample")}</p>
        <p className="nums text-base font-semibold">{t("seat")} 1</p>
      </div>
      <ul className="mt-3 max-h-[26rem] space-y-2 overflow-y-auto pr-0.5">
        {criteria.map((c) => (
          <li key={c.key} className="rounded-[12px] bg-card p-3 shadow-sm">
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 break-words text-sm font-medium">{label(c)}</span>
              <span className="nums shrink-0 text-xs text-muted">{t("outOf", { max: fmt(c.maxMarks) })}</span>
            </div>
            {c.description && <p className="mt-0.5 text-xs text-muted">{c.description}</p>}
            <div className="mt-2 flex items-center justify-between gap-2">
              <button type="button" onClick={() => bump(c, -1)} disabled={get(c) <= 0} aria-label={t("decrease", { name: label(c) })}
                className="press flex size-11 items-center justify-center rounded-full border border-border bg-background disabled:opacity-40">
                <Minus className="size-5" aria-hidden />
              </button>
              <span className={cn("nums text-2xl font-semibold", get(c) === 0 && "text-muted")}>{fmt(get(c))}</span>
              <button type="button" onClick={() => bump(c, 1)} disabled={get(c) >= c.maxMarks} aria-label={t("increase", { name: label(c) })}
                className="press flex size-11 items-center justify-center rounded-full bg-primary text-primary-fg disabled:opacity-40">
                <Plus className="size-5" aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center justify-between rounded-[12px] bg-primary-soft px-3 py-2 text-sm">
        <span className="font-medium">{t("total")}</span>
        <span className="nums font-semibold">{fmt(total)} / {fmt(schemeTotal(criteria))}</span>
      </div>
      <div className="mt-2 flex h-11 items-center justify-center rounded-[12px] bg-primary text-sm font-medium text-primary-fg opacity-60" aria-hidden>{t("submit")}</div>
    </div>
  );
}
