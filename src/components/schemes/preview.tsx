"use client";

import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { schemeTotal } from "@/domain";
import { MarkSheets } from "@/components/print/mark-sheets";
import { useSheetDesign } from "@/components/print/sheet-design";
import type { PrintRound } from "@/lib/api/planning-types";
import { docTranslator } from "@/lib/pdf/i18n";
import "@/lib/pdf/fonts.css";
import "@/app/print/sheet.css";

export type PreviewCriterion = { key: string; name: string; nameTa: string; description: string; maxMarks: number; step: number };

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));

function useLabel() {
  const locale = useLocale();
  const t = useTranslations("schemes.preview");
  return (c: PreviewCriterion) => (locale === "ta" && c.nameTa ? c.nameTa : c.name) || t("unnamed");
}

/** A4 at 96 dpi: 210 x 297 mm. */
const PAGE = { w: 794, h: 1123 };

/** The very sheet the print center prints, with blank rows, shrunk to fit whatever holds it. */
export function PaperPreview({ criteria, editionName, editionId }: { criteria: PreviewCriterion[]; editionName: string; editionId: string }) {
  const locale = useLocale() === "ta" ? "ta" : "en";
  const label = useLabel();
  const { data: design, dataUpdatedAt } = useSheetDesign(editionId);
  // wait for typing to stop before asking the server to draw the imported design again
  const wanted = JSON.stringify(criteria.map((c) => [label(c), c.maxMarks]));
  const [settled, setSettled] = useState(wanted);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(wanted), 500);
    return () => clearTimeout(timer);
  }, [wanted]);
  const box = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ scale: 0, height: PAGE.h });
  useEffect(() => {
    const measure = () => {
      if (box.current && page.current && box.current.clientWidth) setSize({ scale: Math.min(1, box.current.clientWidth / PAGE.w), height: page.current.offsetHeight });
    };
    const watch = new ResizeObserver(measure);
    watch.observe(box.current!);
    watch.observe(page.current!);
    return () => watch.disconnect();
  }, [design?.custom]);
  const round: PrintRound = {
    id: "preview", editionName, year: 0, venue: null, category: "", competition: "", roundLabel: "", stage: "SINGLE", room: null, scheduledAt: null,
    criteria: criteria.map((c) => ({ id: c.key, name: label(c), max: c.maxMarks })),
    judges: [{ slot: 1, name: null }],
    seats: Array.from({ length: 20 }, (_, i) => ({ seat: i + 1, indexNumber: "", name: "", school: "", grade: "" })),
  };
  const framed = design?.custom
    ? `/api/print/mark-sheets-html?${new URLSearchParams({ editionId, locale, sample: "1", criteria: settled, v: String(dataUpdatedAt) })}`
    : null;
  return (
    <div ref={box} className="w-full overflow-hidden" style={{ height: size.height * size.scale }}>
      <div ref={page} className="origin-top-left text-[10pt] leading-[1.35] text-[#111827] [font-family:var(--print-sans)] [&_.pr-sheet]:m-0 [&_.pr-sheet]:min-h-[297mm] [&_.pr-sheet]:max-w-none [&_.pr-sheet]:shadow-none" style={{ width: PAGE.w, transform: `scale(${size.scale})` }} lang={locale}>
        {framed
          ? <iframe src={framed} title={editionName} sandbox="allow-same-origin" tabIndex={-1} className="pointer-events-none block h-[1123px] w-full border-0" />
          : <MarkSheets ctx={{ editionName, year: 0, venue: null }} rounds={[round]} t={docTranslator(locale)} locale={locale} blank />}
      </div>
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
