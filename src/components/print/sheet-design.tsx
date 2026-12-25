"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Download, RotateCcw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { InfoHint } from "@/components/ui/info-hint";
import { apiGet, apiPost } from "@/lib/api/client";

export type SheetOptions = {
  title: { en: string; ta: string };
  footerNote: { en: string; ta: string };
  logo: string | null;
  colour: string | null;
  category: boolean; event: boolean; round: boolean; room: boolean; time: boolean; judge: boolean; judgeSignature: boolean; signDate: boolean;
  venue: boolean; details: boolean; remarks: boolean; signatures: boolean; checkedBy: boolean; footer: boolean;
};
type Design = { custom: boolean; imported: boolean; canEdit: boolean; html: string; options: SheetOptions };
const ERRORS = ["tooBig", "forbidden", "unknownTag", "needsTable"] as const;
export const designKey = (editionId: string) => ["sheet-design", editionId];

/** Whether this edition prints its own imported mark sheet design. */
export function useSheetDesign(editionId: string) {
  return useQuery({ queryKey: designKey(editionId), queryFn: () => apiGet<Design>(`/api/print/get-sheet-template?editionId=${editionId}`) });
}

/** Download the mark sheet design as HTML, import a changed one, or go back to the built-in one. */
export function SheetDesign({ editionId, onChanged }: { editionId: string; onChanged?: () => void }) {
  const t = useTranslations("print.design");
  const client = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [ask, setAsk] = useState(false);
  const { data } = useSheetDesign(editionId);
  if (!data?.canEdit) return null;

  async function save(html: string | null) {
    setPending(true);
    const res = await apiPost("/api/print/save-sheet-template", { editionId, html }, { quiet: true });
    setPending(false);
    setAsk(false);
    if ("error" in res && res.error) {
      const key = ERRORS.find((e) => e === res.error);
      toast.error(key ? t(`errors.${key}`) : t("errors.failed"));
      return;
    }
    await client.invalidateQueries({ queryKey: designKey(editionId) });
    toast.success(html === null ? t("wasReset") : t("imported"));
    onChanged?.();
  }

  function download() {
    const url = URL.createObjectURL(new Blob([data!.html], { type: "text/html" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "mark-sheet-design.html";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        <p className="text-sm font-semibold">{t("title")}</p>
        <InfoHint>{t("hint")}</InfoHint>
        <span className="ml-auto text-xs text-muted">{data.imported ? t("custom") : t("builtIn")}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="secondary" className="h-11" onClick={download}><Download aria-hidden />{t("download")}</Button>
        <Button type="button" variant="secondary" className="h-11" loading={pending} onClick={() => file.current?.click()}><Upload aria-hidden />{t("import")}</Button>
        {data.imported && <Button type="button" variant="secondary" className="col-span-2 h-11" onClick={() => setAsk(true)}><RotateCcw aria-hidden />{t("reset")}</Button>}
      </div>
      <input
        ref={file}
        type="file"
        accept=".html,.htm,text/html"
        className="hidden"
        onChange={async (e) => {
          const chosen = e.target.files?.[0];
          e.target.value = "";
          if (chosen) await save(await chosen.text());
        }}
      />
      <Dialog
        open={ask}
        onOpenChange={setAsk}
        title={t("resetTitle")}
        description={t("resetDesc")}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setAsk(false)}>{t("cancel")}</Button>
            <Button type="button" loading={pending} onClick={() => save(null)}>{t("reset")}</Button>
          </>
        }
      />
    </div>
  );
}
