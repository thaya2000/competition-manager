"use client";

import { useTranslations } from "next-intl";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { IMPORT_FIELDS, REQUIRED_FIELDS, type ImportField } from "@/domain/import";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import type { Mapping, ParsedUpload } from "./types";

export function MapStep({
  parsed,
  mapping,
  onChange,
  onBack,
  onNext,
  busy,
  progress,
}: {
  parsed: ParsedUpload;
  mapping: Mapping;
  onChange: (m: Mapping) => void;
  onBack: () => void;
  onNext: () => void;
  busy: boolean;
  progress: { done: number; total: number } | null;
}) {
  const t = useTranslations("import");
  const missing = REQUIRED_FIELDS.filter((f) => mapping[f] === null);
  const sample = (f: ImportField) => {
    const col = mapping[f];
    if (col === null) return "";
    return parsed.rows.slice(0, 3).map((r) => r.cells[col]).filter(Boolean).join(" · ");
  };

  return (
    <div className="space-y-4">
      {parsed.existing && (
        <div role="status" className="flex items-start gap-3 rounded-[12px] border border-warning/40 bg-warning-soft p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
          <div>
            <p className="font-medium">{parsed.existing.status === "DONE" ? t("map.alreadyImported") : t("map.unfinished")}</p>
            <p className="text-muted">{parsed.existing.status === "DONE" ? t("map.alreadyImportedHint") : t("map.unfinishedHint")}</p>
            <a className="mt-1 inline-block font-medium text-primary underline" href={`/api/import/report/${parsed.existing.batchId}`}>{t("map.previousReport")}</a>
          </div>
        </div>
      )}

      <div className="rounded-[12px] border border-border bg-card">
        <div className="border-b border-border p-4">
          <h2 className="font-semibold">{t("map.title")}</h2>
          <p className="text-sm text-muted">{t("map.hint", { file: parsed.fileName, rows: parsed.rows.length })}</p>
        </div>
        <ul className="divide-y divide-border">
          {IMPORT_FIELDS.map((f) => {
            const required = REQUIRED_FIELDS.includes(f);
            const id = `map-${f}`;
            const isMissing = required && mapping[f] === null;
            return (
              <li key={f} className="grid gap-2 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
                <div className="min-w-0">
                  <label htmlFor={id} className="text-sm font-medium">
                    {t(`fields.${f}`)}
                    {required && <span className="ml-1 text-danger" aria-label={t("map.required")}>*</span>}
                  </label>
                  {mapping[f] !== null && <p className="truncate text-xs text-muted">{sample(f)}</p>}
                </div>
                <Select
                  id={id}
                  value={mapping[f] === null ? "" : String(mapping[f])}
                  aria-invalid={isMissing}
                  className="min-h-11 text-base"
                  onChange={(e) => onChange({ ...mapping, [f]: e.target.value === "" ? null : Number(e.target.value) })}
                >
                  <option value="">{required ? t("map.choose") : t("map.skip")}</option>
                  {parsed.headers.map((h, i) => (
                    <option key={i} value={i}>{h.replace(/\s*\n\s*/g, " / ") || t("map.column", { n: i + 1 })}</option>
                  ))}
                </Select>
              </li>
            );
          })}
        </ul>
      </div>

      {missing.length > 0 && (
        <p role="alert" className="text-sm text-danger">{t("map.missing", { fields: missing.map((f) => t(`fields.${f}`)).join(", ") })}</p>
      )}

      <div className="sticky bottom-0 -mx-4 flex items-center justify-between gap-2 border-t border-border bg-background/90 px-4 py-3 backdrop-blur pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <Button variant="ghost" className="min-h-11" onClick={onBack} disabled={busy}>{t("back")}</Button>
        <div className="flex items-center gap-3">
          {progress && <span className="text-sm text-muted nums" aria-live="polite">{t("map.checking", progress)}</span>}
          <Button className="min-h-11" onClick={onNext} disabled={missing.length > 0} loading={busy}>
            {t("map.next")}<ArrowRight aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );
}
