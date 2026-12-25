"use client";

import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowLeft, Check, Download, ImagePlus, Maximize2, RotateCcw, Trash2, Upload, Wallpaper } from "lucide-react";
import { toLogo } from "@/components/print/mark-sheet-designer";
import { SwitchRow } from "@/components/setup/switch";
import { useApi } from "@/components/setup/staff-page";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { apiPost } from "@/lib/api/client";
import type { CertificateDesign, CertificateWords, Template } from "@/lib/api/setup-types";
import { uploadTemplateBackground } from "@/lib/api/setup";
import { CertificatePreview } from "./certificate-preview";
import { certificateDocument, renderCertificateBody, sampleContext } from "./document";

const LOOK = ["showLogo", "school", "border", "corners"] as const;
/** Each footer part with its on/off switch and, where it has one, its own wording. */
const FOOT = [["sign1", "signer1"], ["sign2", "signer2"], ["date", "dateLabel"], ["verify", "serialLabel"]] as const;
/** Details that are filled in per person, shown as plain words in the text box instead of codes. */
const TOKENS = [["place", "{{placeOrdinal}}"], ["event", "{{competition.name}}"], ["category", "{{category.name}}"], ["competition", "{{edition.name}}"]] as const;
const ERRORS = ["tooLong", "tooBig", "forbidden", "colour", "logoTooBig", "logoType", "badType", "tooLarge"] as const;

/** Choices, wording and pictures on the left, the finished certificate on the right. Every change saves itself. */
export function CertificateDesigner({ template, editionName }: { template: Template; editionName: string }) {
  const t = useTranslations("certificates.templates.design");
  const tk = useTranslations("certificates.kind");
  const all = useApi<Template[]>(`/api/certificates/list-templates?editionId=${template.editionId}`);
  const [full, setFull] = useState(false);
  const body = useRef<HTMLTextAreaElement>(null);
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
    const sample = sampleContext(lang, template.kind);
    const ctx = { ...sample, edition: { ...(sample.edition as object), name: editionName }, backgroundUrl: template.backgroundUrl ?? "" };
    return certificateDocument({ bodies: [renderCertificateBody(template.html, ctx)], css: template.css ?? "", lang, spec: { pageSize: template.pageSize, orientation: template.orientation } });
  }, [template, lang, editionName]);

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

  const tile = (part: (typeof LOOK)[number]) => {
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

  /** Boxes start with the usual wording, ready to edit; leaving it unchanged stores nothing. */
  const usual = (key: keyof CertificateWords) => source.data?.words[key] ?? "";
  const friendly = (text: string) => TOKENS.reduce((out, [name, code]) => out.replaceAll(code, `[${t(`tokens.${name}`)}]`), text);
  const coded = (text: string) => TOKENS.reduce((out, [name, code]) => out.replaceAll(`[${t(`tokens.${name}`)}]`, code), text);
  const shown = (key: keyof CertificateWords) => friendly(design.words[key] || usual(key));
  const type = (key: keyof CertificateWords, text: string) => {
    const value = coded(text);
    setDraft({ ...design, words: { ...design.words, [key]: value === usual(key) ? "" : value } });
  };
  const leave = (key: keyof CertificateWords) => {
    if (design.words[key] !== template.design!.words[key]) void save(design);
  };
  const box = (key: keyof CertificateWords, label: string) => (
    <Input id={`word-${key}`} aria-label={label} lang={lang} maxLength={120} className="h-11 text-base" value={shown(key)} onChange={(e) => type(key, e.target.value)} onBlur={() => leave(key)} />
  );

  function insert(name: (typeof TOKENS)[number][0]) {
    const text = shown("body");
    const at = body.current?.selectionStart ?? text.length;
    const before = text.slice(0, at);
    const gap = before === "" || /\s$/.test(before) ? "" : " ";
    const value = coded(`${before}${gap}[${t(`tokens.${name}`)}]${text.slice(body.current?.selectionEnd ?? at)}`);
    void save({ ...design, words: { ...design.words, body: value } });
  }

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

  const preview = <CertificatePreview srcDoc={doc} spec={spec} title={t("preview")} />;

  return (
    <div className="space-y-3">
      {/* one row: the way back, and every certificate of the competition one click apart */}
      <div className="flex flex-wrap items-center gap-2">
      <h1 className="sr-only">{template.name}</h1>
      <Button asChild variant="secondary" size="icon" className="size-11"><Link href="/setup/templates" aria-label={t("back")} title={t("back")}><ArrowLeft aria-hidden /></Link></Button>
      <nav aria-label={t("switch")} className="flex flex-wrap gap-1 rounded-[12px] bg-primary-soft/60 p-1 sm:w-fit">
        {(all.data ?? [template]).map((x) => (
          <Link key={x.id} href={`/setup/templates/edit?id=${x.id}`} aria-current={x.id === template.id ? "page" : undefined}
            className={`press inline-flex min-h-11 items-center gap-1.5 rounded-[9px] px-3 text-sm font-semibold ${x.id === template.id ? "bg-card text-primary shadow-sm" : "text-muted"}`}>
            {tk(x.kind)}
            <span className="text-xs font-medium opacity-70">{x.locale === "ta" ? "தமிழ்" : "English"}</span>
          </Link>
        ))}
      </nav>
              <div className="flex flex-wrap gap-2 sm:ml-auto">
                <Button type="button" variant="secondary" className="h-11" onClick={download}><Download aria-hidden />{t("download")}</Button>
                <Button type="button" variant="secondary" className="h-11" onClick={() => htmlFile.current?.click()}><Upload aria-hidden />{t("import")}</Button>
                {design.customHtml && <Button type="button" variant="ghost" className="h-11 text-danger" onClick={() => void save({ ...design, customHtml: null })}><RotateCcw aria-hidden />{t("reset")}</Button>}
              </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* wording and parts, in the order they appear on the certificate */}
        <Card className="@container order-last min-w-0 xl:order-none">
          <CardContent className="grid gap-x-5 gap-y-3 p-3 @lg:grid-cols-2">
            <div className="space-y-2">
              <h2 className="border-b border-border pb-2 text-sm font-semibold">{t("textPart")}</h2>
              <Field label={t("words.title")} htmlFor="word-title">{box("title", t("words.title"))}</Field>
              <Field label={t("words.lead")} htmlFor="word-lead">{box("lead", t("words.lead"))}</Field>
              <Field label={t("words.body")} htmlFor="word-body">
                <Textarea id="word-body" ref={body} lang={lang} maxLength={600} className="min-h-28 text-base" value={shown("body")} onChange={(e) => type("body", e.target.value)} onBlur={() => leave("body")} />
              </Field>
              <div className="flex flex-wrap gap-1.5">
                {TOKENS.map(([name]) => (
                  <button key={name} type="button" onClick={() => insert(name)} className="press min-h-11 rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary">
                    + {t(`tokens.${name}`)}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <h2 className="border-b border-border pb-2 text-sm font-semibold">{t("footPart")}</h2>
              {FOOT.map(([part, key]) => (
                <div key={part}>
                  <SwitchRow id={`show-${part}`} label={t(`show.${part}`)} checked={design[part]} onChange={(v) => void save({ ...design, [part]: v })} />
                  {design[part] && box(key, t(`words.${key}`))}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <div className="min-w-0 space-y-3 xl:sticky xl:top-4 xl:self-start">
          <button type="button" onClick={() => setFull(true)} aria-label={t("fullScreen")} title={t("fullScreen")} className="relative block w-full cursor-zoom-in">
            <span className="pointer-events-none block">{preview}</span>
            <span aria-hidden className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-white"><Maximize2 className="size-3.5" />{t("fullScreen")}</span>
          </button>
          <Card>
            <CardContent className="space-y-2 p-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{LOOK.map((part) => tile(part))}</div>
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
              </div>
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
            {chooser(htmlFile, ".html,.htm,text/html", async (file) => {
              if (file.size > 100_000) return void fail("tooBig");
              if (await save({ ...design, customHtml: await file.text() })) toast.success(t("imported"));
            })}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={full} onOpenChange={setFull} title={t("preview")} size="xl" className="max-w-5xl">
        {full && preview}
      </Dialog>
    </div>
  );
}
