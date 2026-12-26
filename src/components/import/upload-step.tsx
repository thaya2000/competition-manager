"use client";

import { Dots } from "@/components/ui/dots";
import { apiPost } from "@/lib/api/client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Columns3, Download, FileSpreadsheet, UploadCloud } from "lucide-react";
import { REQUIRED_FIELDS, type ImportField } from "@/domain/import/types";
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/ui/info-hint";
import { ErrorState } from "@/components/states";
import { cn } from "@/lib/utils";
import type { ImportLookups, ParsedUpload } from "./types";

const MAX_BYTES = 10 * 1024 * 1024;

export function UploadStep({ onParsed, aside, lookups }: { onParsed: (p: ParsedUpload) => void; aside: React.ReactNode; lookups: ImportLookups }) {
  const t = useTranslations("import.upload");
  const tf = useTranslations("import.fields");
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const coded = (c: ImportLookups["categories"][number]) => c.competitions.flatMap((p) => (p.code ? [p.code] : []));
  const category = lookups.categories.find((c) => coded(c).length > 1) ?? lookups.categories[0];
  const sample = (f: ImportField) =>
    f === "category" ? category?.code : f === "competitions" ? category && coded(category).slice(0, 2).join("; ") : t(`sample.${f}`);

  async function handle(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!/\.(xlsx|csv)$/i.test(file.name)) return setError("type");
    if (file.size > MAX_BYTES) return setError("size");
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const data = await apiPost<{ ok: true } & ParsedUpload>("/api/import/parse", fd);
      if (!data.ok) {
        setError(data.error ?? "unreadable");
        return;
      }
      onParsed(data);
    } catch {
      setError("network");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)]">
      <div className="flex flex-col gap-3">
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); void handle(e.dataTransfer.files[0]); }}
          className="flex flex-1 flex-col rounded-[24px] border border-border/60 bg-card p-2 shadow-[var(--shadow-md)]"
        >
          <div className={cn(
            "flex min-h-56 flex-1 flex-col items-center justify-center rounded-[18px] border-2 border-dashed bg-gradient-to-b px-6 py-6 text-center transition-colors",
            drag ? "border-primary from-primary-soft to-primary-soft" : "border-primary/30 from-primary-soft/70 to-transparent",
          )}>
            <div className="mb-4 flex size-16 items-center justify-center rounded-[20px] bg-gradient-to-br from-[#6d75f6] to-[#4338ca] text-white shadow-[0_14px_28px_-10px_rgb(67_56_202/0.7)]">
              {busy ? <Dots /> : <UploadCloud className="size-7" aria-hidden />}
            </div>
            <div className="flex items-center gap-1">
              <h2 className="text-xl font-semibold">{busy ? t("reading") : t("dropTitle")}</h2>
              <InfoHint>{t("dropHint")}</InfoHint>
            </div>
            <input
              ref={inputRef}
              id="import-file"
              type="file"
              accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(e) => void handle(e.target.files?.[0])}
            />
            <Button className="mt-4 min-h-11 rounded-full bg-gradient-to-br from-[#6d75f6] to-[#4338ca] px-6 text-white shadow-[0_10px_22px_-8px_rgb(67_56_202/0.7)]" onClick={() => inputRef.current?.click()} disabled={busy}>
              <FileSpreadsheet aria-hidden />{t("choose")}
            </Button>
            <p className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-muted">
              {["XLSX", "CSV"].map((x) => <span key={x} className="rounded-full border border-border bg-card px-2.5 py-1 font-semibold">{x}</span>)}
              <span>{t("limits")}</span>
            </p>
          </div>
        </div>

        {/* what a good file looks like, using this edition's own codes */}
        <div className="overflow-hidden rounded-[20px] border border-border/60 bg-card shadow-[var(--shadow-md)]">
          <p className="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold"><Columns3 className="size-4 text-primary" aria-hidden />{t("example")}</p>
          <div className="mac-scroll overflow-x-auto" tabIndex={0} role="region" aria-label={t("example")}>
            <table className="w-full whitespace-nowrap text-left text-xs">
              <thead className="bg-primary-soft text-primary">
                <tr>{REQUIRED_FIELDS.map((f) => <th key={f} className="px-3 py-2 font-semibold first:pl-4">{tf(f)}</th>)}</tr>
              </thead>
              <tbody>
                <tr>{REQUIRED_FIELDS.map((f) => <td key={f} className="nums px-3 py-2.5 text-muted first:pl-4">{sample(f)}</td>)}</tr>
              </tbody>
            </table>
          </div>
        </div>

        {error && (
          <div aria-live="polite">
            <ErrorState title={t("errors.title")} description={t(`errors.${error}`)} />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <div className="rounded-[20px] border border-border/60 bg-card p-4 shadow-[var(--shadow-md)]">
          <div className="mb-3 flex items-center gap-3">
            <span aria-hidden className="flex size-10 items-center justify-center rounded-[12px] bg-gradient-to-br from-[#34d399] to-[#047857] text-white shadow-sm"><Download className="size-5" /></span>
            <p className="font-semibold">{t("templateTitle")}</p>
            <InfoHint>{t("templateHint")}</InfoHint>
          </div>
          <Button variant="secondary" asChild className="min-h-11 w-full rounded-full">
            <a href="/api/import/template"><Download aria-hidden />{t("templateDownload")}</a>
          </Button>
        </div>
        {aside}
      </div>
    </div>
  );
}
