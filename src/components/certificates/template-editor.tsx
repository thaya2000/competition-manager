"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ImagePlus, Save, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { saveTemplate, uploadTemplateBackground } from "@/lib/api/setup";
import { CertificatePreview } from "./certificate-preview";
import { CERTIFICATE_PLACEHOLDERS, certificateDocument, renderCertificateBody, sampleContext } from "./document";

export type EditableTemplate = {
  id: string;
  name: string;
  kind: "WINNER" | "PARTICIPATION";
  locale: "en" | "ta";
  html: string;
  css: string;
  backgroundUrl: string | null;
  pageSize: string;
  orientation: string;
};

export function TemplateEditor({ template }: { template: EditableTemplate }) {
  const t = useTranslations("certificates.templates.editor");
  const tl = useTranslations("certificates.templates.language");
  const [name, setName] = useState(template.name);
  const [html, setHtml] = useState(template.html);
  const [css, setCss] = useState(template.css);
  const [bg, setBg] = useState(template.backgroundUrl);
  const [previewLang, setPreviewLang] = useState<"en" | "ta">(template.locale);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [uploading, setUploading] = useState(false);
  const htmlRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const spec = { pageSize: template.pageSize, orientation: template.orientation };
  const doc = useMemo(() => {
    const ctx = { ...sampleContext(previewLang, template.kind), backgroundUrl: bg ?? "" };
    return certificateDocument({ bodies: [renderCertificateBody(html, ctx)], css, lang: previewLang, spec });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, css, bg, previewLang, template.kind, template.pageSize, template.orientation]);

  const errText = (e: string) => (["invalid", "noEdition", "notFound", "badType", "tooLarge"].includes(e) ? t(`errors.${e}` as never) : t("errors.unknown"));
  const touch = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setDirty(true);
    setMsg(null);
  };

  function insert(key: string) {
    const el = htmlRef.current;
    const token = `{{${key}}}`;
    const start = el?.selectionStart ?? html.length;
    const end = el?.selectionEnd ?? html.length;
    const next = html.slice(0, start) + token + html.slice(end);
    touch(setHtml)(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  async function upload(file: File) {
    setUploading(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("id", template.id);
      const r = await uploadTemplateBackground(fd);
      if (r.ok) touch(setBg)(r.url);
      else setMsg({ ok: false, text: errText(r.error) });
    } catch {
      setMsg({ ok: false, text: t("uploadFailed") });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function save() {
    start(async () => {
      try {
        const r = await saveTemplate({ id: template.id, name, html, css, backgroundUrl: bg });
        if (r.ok) {
          setDirty(false);
          setMsg({ ok: true, text: t("saved") });
        } else setMsg({ ok: false, text: errText(r.error) });
      } catch {
        setMsg({ ok: false, text: t("errors.unknown") });
      }
    });
  }

  const mono = "min-h-64 font-mono text-[13px] leading-relaxed [tab-size:2]";

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        <Card>
          <CardContent className="space-y-4">
            <Field label={t("name")} htmlFor="tpl-name" required>
              <Input id="tpl-name" className="h-11 text-base" value={name} maxLength={120} onChange={(e) => touch(setName)(e.target.value)} />
            </Field>
            <div>
              <p className="mb-1.5 text-sm font-medium">{t("background")}</p>
              <div className="flex flex-wrap items-center gap-2">
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" id="tpl-bg" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
                <Button type="button" variant="secondary" className="min-h-11" loading={uploading} onClick={() => fileRef.current?.click()}>
                  <ImagePlus aria-hidden />{t("uploadBackground")}
                </Button>
                {bg && (
                  <Button type="button" variant="ghost" className="min-h-11" onClick={() => touch(setBg)(null)}>
                    <X aria-hidden />{t("removeBackground")}
                  </Button>
                )}
              </div>
              <p className="mt-1 text-xs text-muted">{t("backgroundHint")}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-3">
            <div>
              <h3 className="text-sm font-medium">{t("placeholders")}</h3>
              <p className="text-xs text-muted">{t("placeholdersHint")}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CERTIFICATE_PLACEHOLDERS.map((k) => (
                <button key={k} type="button" onClick={() => insert(k)} className="press min-h-9 rounded-full bg-primary-soft px-3 font-mono text-xs text-primary">
                  {k}
                </button>
              ))}
            </div>
            <Field label={t("html")} htmlFor="tpl-html" required>
              <Textarea id="tpl-html" ref={htmlRef} spellCheck={false} className={mono} value={html} onChange={(e) => touch(setHtml)(e.target.value)} />
            </Field>
            <Field label={t("css")} htmlFor="tpl-css">
              <Textarea id="tpl-css" spellCheck={false} className={mono} value={css} onChange={(e) => touch(setCss)(e.target.value)} />
            </Field>
          </CardContent>
        </Card>
      </div>

      <div className="min-w-0 space-y-4 xl:sticky xl:top-4 xl:self-start">
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-sm font-medium text-muted">{t("preview")}</h2>
          <div className="w-40">
            <Select aria-label={t("previewLang")} className="h-11 text-base" value={previewLang} onChange={(e) => setPreviewLang(e.target.value as "en" | "ta")}>
              <option value="en">{tl("en")}</option>
              <option value="ta">{tl("ta")}</option>
            </Select>
          </div>
        </div>
        <CertificatePreview srcDoc={doc} spec={spec} title={t("preview")} />
        <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] flex flex-wrap items-center gap-3 rounded-[12px] border border-border bg-card/95 p-3 shadow-md backdrop-blur lg:bottom-4">
          <Button className="h-11" loading={pending} onClick={save} disabled={!dirty && !pending}>
            <Save aria-hidden />{t("save")}
          </Button>
          <p role="status" className={msg ? (msg.ok ? "text-sm text-success" : "text-sm text-danger") : "text-sm text-muted"}>
            {msg ? msg.text : dirty ? t("unsaved") : ""}
          </p>
        </div>
      </div>
    </div>
  );
}
