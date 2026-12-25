"use client";

import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Check, Download, ImagePlus, RotateCcw, Trash2, Upload, Wallpaper } from "lucide-react";
import { toLogo } from "@/components/print/mark-sheet-designer";
import { useApi } from "@/components/setup/staff-page";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { apiPost } from "@/lib/api/client";
import type { CertificateDesign, CertificateWords, Template } from "@/lib/api/setup-types";
import { uploadTemplateBackground } from "@/lib/api/setup";
import { CertificatePreview } from "./certificate-preview";
import { certificateDocument, renderCertificateBody, sampleContext } from "./document";

const PARTS = ["showLogo", "school", "border", "corners", "sign1", "sign2", "date", "verify"] as const;
const WORDS = ["title", "lead", "body", "signer1", "signer2", "dateLabel", "serialLabel"] as const;
const ERRORS = ["tooLong", "tooBig", "forbidden", "colour", "logoTooBig", "logoType", "badType", "tooLarge"] as const;

/** Choices, wording and pictures on the left, the finished certificate on the right. Every change saves itself. */
export function CertificateDesigner({ template }: { template: Template }) {
  const t = useTranslations("certificates.templates.design");
  const client = useQueryClient();
  const logoFile = useRef<HTMLInputElement>(null);
  const backFile = useRef<HTMLInputElement>(null);
  const htmlFile = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<CertificateDesign | null>(null);
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);
  const source = useApi<{ html: string; words: CertificateWords }>(`/api/certificates/get-design-source?id=${encodeURIComponent(template.id)}&v=${template.design?.customHtml?.length ?? 0}`);
  const design = draft ?? template.design!;
  const lang = template.locale === "ta" ? "ta" : "en";
  const spec = { pageSize: template.pageSize, orientation: template.orientation };
  const doc = useMemo(() => {
    const ctx = { ...sampleContext(lang, template.kind), backgroundUrl: template.backgroundUrl ?? "" };
    return certificateDocument({ bodies: [renderCertificateBody(template.html, ctx)], css: template.css ?? "", lang, spec: { pageSize: template.pageSize, orientation: template.orientation } });
  }, [template, lang]);

  const fail = (error: unknown) => toast.error(t(`errors.${ERRORS.find((e) => e === error) ?? "failed"}`));

  async function save(next: CertificateDesign, backgroundUrl = template.backgroundUrl) {
    setDraft(next);
    const res = await apiPost("/api/certificates/save-template-design", { id: template.id, name: template.name, design: next, backgroundUrl }, { quiet: true });
    if ("error" in res && res.error) {
      fail(res.error);
      setDraft(null);
      return false;
    }
    await client.invalidateQueries();
    return true;
  }

  /** The colour picker reports every move; save once it rests. */
  const pick = (next: CertificateDesign) => {
    setDraft(next);
    clearTimeout(pending.current);
    pending.current = setTimeout(() => void save(next), 600);
  };

  const tile = (part: (typeof PARTS)[number]) => {
    const on = design[part];
    return (
      <button key={part} type="button" role="switch" aria-checked={on} onClick={() => void save({ ...design, [part]: !on })}
        className={`press flex min-h-11 items-center justify-between gap-2 rounded-[10px] border px-3 text-left text-sm font-medium transition-colors ${on ? "border-primary/40 bg-primary-soft/50 text-foreground" : "border-border text-muted"}`}>
        <span className="min-w-0">{t(`show.${part}`)}</span>
        <span aria-hidden className={`grid size-5 shrink-0 place-items-center rounded-[6px] border ${on ? "border-primary bg-primary text-white" : "border-border bg-card"}`}>
          {on && <Check className="size-3.5" />}
        </span>
      </button>
    );
  };

  const word = (key: keyof CertificateWords) => {
    const props = {
      id: `word-${key}`,
      lang,
      value: design.words[key],
      placeholder: source.data?.words[key] ?? "",
      onChange: (e: { target: { value: string } }) => setDraft({ ...design, words: { ...design.words, [key]: e.target.value } }),
      onBlur: () => { if (design.words[key] !== template.design!.words[key]) void save(design); },
    };
    return (
      <div key={key} className={key === "title" || key === "lead" || key === "body" ? "col-span-full" : ""}>
        <Field label={t(`words.${key}`)} htmlFor={props.id}>
          {key === "body" ? <Textarea {...props} maxLength={600} className="min-h-24 text-base" /> : <Input {...props} maxLength={120} className="h-11 text-base" />}
        </Field>
      </div>
    );
  };

  /** A file input that stays out of sight behind its button. */
  const chooser = (ref: React.RefObject<HTMLInputElement | null>, accept: string, use: (file: File) => Promise<void>) => (
    <input ref={ref} type="file" accept={accept} className="hidden" onChange={async (e) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (file) await use(file);
    }} />
  );

  function download() {
    if (!source.data) return;
    const url = URL.createObjectURL(new Blob([source.data.html], { type: "text/html" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "certificate.html" });
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[18rem_minmax(0,1fr)_18rem] xl:items-start">
      <Card className="min-w-0">
        <CardContent className="space-y-3 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" className="h-11 flex-1" onClick={() => logoFile.current?.click()}><ImagePlus aria-hidden />{t(design.logo ? "changeLogo" : "addLogo")}</Button>
            {design.logo && <Button type="button" variant="ghost" size="icon" className="size-11 text-danger" onClick={() => void save({ ...design, logo: null })} aria-label={t("removeLogo")} title={t("removeLogo")}><Trash2 aria-hidden /></Button>}
            <Button type="button" variant="secondary" className="h-11 flex-1" onClick={() => backFile.current?.click()}><Wallpaper aria-hidden />{t("background")}</Button>
            {template.backgroundUrl && <Button type="button" variant="ghost" size="icon" className="size-11 text-danger" onClick={() => void save(design, null)} aria-label={t("removeBackground")} title={t("removeBackground")}><Trash2 aria-hidden /></Button>}
            <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
              {t("colour")}
              <input type="color" className="h-11 w-14 cursor-pointer rounded-[10px] border border-border bg-white p-1" value={design.colour ?? "#b8932f"} onChange={(e) => pick({ ...design, colour: e.target.value })} />
            </label>
            {design.colour && <Button type="button" variant="ghost" size="icon" className="size-11" onClick={() => void save({ ...design, colour: null })} aria-label={t("usualColour")} title={t("usualColour")}><RotateCcw aria-hidden /></Button>}
            {chooser(logoFile, "image/png,image/jpeg,image/webp", async (file) => {
              try {
                await save({ ...design, logo: await toLogo(file) });
              } catch {
                fail("logoType");
              }
            })}
            {chooser(backFile, "image/png,image/jpeg,image/webp", async (file) => {
              const fd = new FormData();
              fd.set("file", file);
              fd.set("id", template.id);
              const r = await uploadTemplateBackground(fd);
              if (r.ok) await save(design, r.url);
              else fail(r.error);
            })}
          </div>
          <div className="grid grid-cols-2 gap-2">{PARTS.map((p) => tile(p))}</div>
          <div className="flex flex-wrap gap-2 border-t border-border pt-3">
            <Button type="button" variant="secondary" className="h-11 flex-1" onClick={download}><Download aria-hidden />{t("download")}</Button>
            <Button type="button" variant="secondary" className="h-11 flex-1" onClick={() => htmlFile.current?.click()}><Upload aria-hidden />{t("import")}</Button>
            {design.customHtml && <Button type="button" variant="ghost" className="h-11 text-danger" onClick={() => void save({ ...design, customHtml: null })}><RotateCcw aria-hidden />{t("reset")}</Button>}
            {chooser(htmlFile, ".html,.htm,text/html", async (file) => {
              if (file.size > 100_000) return void fail("tooBig");
              if (await save({ ...design, customHtml: await file.text() })) toast.success(t("imported"));
            })}
          </div>
        </CardContent>
      </Card>
      {/* on a phone the certificate comes first */}
      <div className="order-first min-w-0 xl:order-none xl:sticky xl:top-4">
        <CertificatePreview srcDoc={doc} spec={spec} title={t("preview")} />
      </div>
      <Card className="min-w-0">
        <CardContent className="grid grid-cols-2 gap-2 p-3">{WORDS.map((k) => word(k))}</CardContent>
      </Card>
    </div>
  );
}
