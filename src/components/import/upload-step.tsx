"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Download, FileSpreadsheet, Loader2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/states";
import { cn } from "@/lib/utils";
import type { ParsedUpload } from "./types";

const MAX_BYTES = 10 * 1024 * 1024;

export function UploadStep({ onParsed }: { onParsed: (p: ParsedUpload) => void }) {
  const t = useTranslations("import.upload");
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handle(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!/\.(xlsx|csv)$/i.test(file.name)) return setError("type");
    if (file.size > MAX_BYTES) return setError("size");
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await fetch("/api/import/parse", { method: "POST", body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setError(data?.error ?? "unreadable");
        return;
      }
      onParsed(data as ParsedUpload);
    } catch {
      setError("network");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); void handle(e.dataTransfer.files[0]); }}
        className={cn(
          "flex flex-col items-center rounded-[16px] border-2 border-dashed px-6 py-12 text-center transition-colors",
          drag ? "border-primary bg-primary-soft" : "border-border bg-card",
        )}
      >
        <div className="mb-4 flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary">
          {busy ? <Loader2 className="size-6 animate-spin" aria-hidden /> : <UploadCloud className="size-6" aria-hidden />}
        </div>
        <h2 className="text-lg font-semibold">{busy ? t("reading") : t("dropTitle")}</h2>
        <p className="mt-1 max-w-md text-sm text-muted">{t("dropHint")}</p>
        <input
          ref={inputRef}
          id="import-file"
          type="file"
          accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => void handle(e.target.files?.[0])}
        />
        <Button className="mt-5 min-h-11" onClick={() => inputRef.current?.click()} disabled={busy}>
          <FileSpreadsheet aria-hidden />{t("choose")}
        </Button>
        <p className="mt-3 text-xs text-muted">{t("limits")}</p>
      </div>

      {error && (
        <div aria-live="polite">
          <ErrorState title={t("errors.title")} description={t(`errors.${error}`)} />
        </div>
      )}

      <div className="flex flex-col items-start gap-2 rounded-[12px] border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-medium">{t("templateTitle")}</p>
          <p className="text-sm text-muted">{t("templateHint")}</p>
        </div>
        <Button variant="secondary" asChild className="min-h-11">
          <a href="/api/import/template"><Download aria-hidden />{t("templateDownload")}</a>
        </Button>
      </div>
    </div>
  );
}
