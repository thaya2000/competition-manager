"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Fetches the workbook (so failures can be shown inline) and hands it to the browser as a download. */
export function ExportButton({ editionId }: { editionId: string }) {
  const t = useTranslations("admin.export");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = async () => {
    setBusy(true); setFailed(false);
    try {
      const res = await fetch(`/api/export/everything?edition=${encodeURIComponent(editionId)}`);
      if (!res.ok) throw new Error(String(res.status));
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "export.xlsx";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url; a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch { setFailed(true); } finally { setBusy(false); }
  };
  return (
    <div>
      <Button size="lg" className="h-12 w-full sm:w-auto" onClick={run} loading={busy}>{!busy && <Download aria-hidden />}{busy ? t("preparing") : t("download")}</Button>
      {failed && <p role="alert" className="mt-3 text-sm text-danger">{t("failed")}</p>}
    </div>
  );
}
