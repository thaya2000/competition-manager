"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Check, ImagePlus, Maximize2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { PaperPreview, type PreviewCriterion } from "@/components/schemes/preview";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { apiPost } from "@/lib/api/client";
import { designKey, SheetDesign, useSheetDesign, type SheetOptions } from "./sheet-design";

const SWITCHES = ["venue", "remarks", "footer"] as const;
const GROUPS = [
  ["details", ["category", "event", "round", "room", "time", "judge"]],
  ["signatures", ["judgeSignature", "checkedBy", "signDate"]],
] as const;
const TABS = ["show", "text", "html"] as const;
const ERRORS = ["tooLong", "logoTooBig", "logoType", "colour"] as const;

/** Shrinks a chosen picture so it stays small inside every sheet. */
async function toLogo(file: File) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 600 / image.width, 240 / image.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

/** One design for every mark sheet of the edition: switches and wording on the left, the A4 sheet on the right. */
export function MarkSheetDesigner({ editionId, editionName }: { editionId: string; editionName: string }) {
  const t = useTranslations("print.design");
  const client = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const [full, setFull] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]>("show");
  const [draft, setDraft] = useState<SheetOptions | null>(null);
  const { data } = useSheetDesign(editionId);
  const options = draft ?? data?.options;
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The colour picker reports every move; save once it rests. */
  const pick = (next: SheetOptions) => {
    setDraft(next);
    clearTimeout(pending.current);
    pending.current = setTimeout(() => void save(next), 600);
  };
  const sample: PreviewCriterion[] = [1, 2, 3].map((n) => ({ key: `c${n}`, name: t("sample", { n }), nameTa: "", description: "", maxMarks: 10, step: 0.1 }));

  async function save(next: SheetOptions) {
    setDraft(next);
    const res = await apiPost("/api/print/save-sheet-options", { editionId, options: next }, { quiet: true });
    if ("error" in res && res.error) {
      const key = ERRORS.find((e) => e === res.error);
      toast.error(key ? t(`errors.${key}`) : t("errors.failed"));
      setDraft(null);
      return;
    }
    await client.invalidateQueries({ queryKey: designKey(editionId) });
  }

  /** Text is kept while typing and saved on leaving the box. */
  const words = (key: "title" | "footerNote", lang: "en" | "ta", max: number) => (
    <Field label={t(`${key === "title" ? "heading" : key}.${lang}`)} htmlFor={`${key}-${lang}`}>
      <Input id={`${key}-${lang}`} lang={lang} maxLength={max} className="h-11 text-base" value={options![key][lang]}
        onChange={(e) => setDraft({ ...options!, [key]: { ...options![key], [lang]: e.target.value } })}
        onBlur={() => { if (data && options![key][lang] !== data.options[key][lang]) void save(options!); }} />
    </Field>
  );

  /** An on/off pill: a tick when shown, a plus when hidden. A group's own pill is filled. */
  const toggle = (s: Exclude<keyof SheetOptions, "title" | "footerNote" | "logo" | "colour">, group = false) => {
    const on = options![s];
    return (
      <button key={s} type="button" role="switch" aria-checked={on} onClick={() => void save({ ...options!, [s]: !on })}
        className={`press inline-flex min-h-11 items-center gap-1 rounded-full border px-2.5 text-[13px] font-medium transition-colors [&>svg]:size-3.5 ${on ? (group ? "border-primary bg-primary text-white" : "border-primary/40 bg-primary/10 text-primary") : "border-border text-muted"}`}>
        {on ? <Check aria-hidden /> : <Plus aria-hidden />}
        {t(`show.${s}`)}
      </button>
    );
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,24rem)_minmax(0,30rem)]">
      <div className="min-w-0 xl:sticky xl:top-4 xl:self-start">
        <Card>
          <CardContent className="space-y-3 p-3">
            <div role="tablist" className="grid grid-cols-3 gap-1 rounded-[12px] bg-primary-soft/60 p-1">
              {TABS.map((k) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                  className={`press min-h-11 rounded-[9px] px-2 text-sm font-semibold transition-colors ${tab === k ? "bg-card text-primary shadow-sm" : "text-muted"}`}>
                  {t(`tabs.${k}`)}
                </button>
              ))}
            </div>
            {options && tab === "show" && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-1.5">{SWITCHES.map((s) => toggle(s))}</div>
                {GROUPS.map(([group, parts]) => (
                  <div key={group} className="flex flex-wrap gap-1.5 border-t border-border pt-2.5">
                    {toggle(group, true)}
                    {options[group] && parts.map((s) => toggle(s))}
                  </div>
                ))}
              </div>
            )}
            {options && tab === "text" && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2">
                  <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                    {t("colour")}
                    <input type="color" className="h-11 w-14 cursor-pointer rounded-[8px] border border-border bg-white p-1" value={options.colour ?? "#151833"} onChange={(e) => pick({ ...options, colour: e.target.value })} />
                  </label>
                  {options.colour && <Button type="button" variant="ghost" size="icon" className="size-11" onClick={() => void save({ ...options, colour: null })} aria-label={t("usualColour")} title={t("usualColour")}><RotateCcw aria-hidden /></Button>}
                  </div>
                  {options.logo && (
                    // eslint-disable-next-line @next/next/no-img-element -- a data URL kept with the design
                    <img src={options.logo} alt={t("logo")} className="h-12 max-w-40 rounded-[8px] border border-border bg-white object-contain p-1" />
                  )}
                  <Button type="button" variant="secondary" className="h-11" onClick={() => file.current?.click()}><ImagePlus aria-hidden />{t(options.logo ? "changeLogo" : "addLogo")}</Button>
                  {options.logo && <Button type="button" variant="ghost" size="icon" className="size-11 text-danger" onClick={() => void save({ ...options, logo: null })} aria-label={t("removeLogo")} title={t("removeLogo")}><Trash2 aria-hidden /></Button>}
                  <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                    onChange={async (e) => {
                      const chosen = e.target.files?.[0];
                      e.target.value = "";
                      if (!chosen) return;
                      try {
                        await save({ ...options, logo: await toLogo(chosen) });
                      } catch {
                        toast.error(t("errors.logoType"));
                      }
                    }} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {words("title", "en", 60)}
                  {words("title", "ta", 60)}
                  {words("footerNote", "en", 200)}
                  {words("footerNote", "ta", 200)}
                </div>
              </div>
            )}
            {tab === "html" && <SheetDesign editionId={editionId} />}
          </CardContent>
        </Card>
      </div>

      <aside aria-label={t("preview")} className="min-w-0 xl:sticky xl:top-4 xl:self-start">
        <Card>
          <CardContent className="space-y-3 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="pl-1 text-sm font-semibold">{t("preview")}</p>
              <Button type="button" variant="secondary" size="icon" className="size-11" onClick={() => setFull(true)} aria-label={t("fullScreen")} title={t("fullScreen")}><Maximize2 aria-hidden /></Button>
            </div>
            <div className="overflow-hidden rounded-[6px] border border-border bg-white shadow-md"><PaperPreview criteria={sample} editionName={editionName} editionId={editionId} /></div>
          </CardContent>
        </Card>
      </aside>

      <Dialog open={full} onOpenChange={setFull} title={t("preview")} size="xl" className="max-w-[calc(210mm+2.5rem)]">
        {full && <div className="overflow-hidden rounded-[6px] border border-border bg-white shadow-md"><PaperPreview criteria={sample} editionName={editionName} editionId={editionId} /></div>}
      </Dialog>
    </div>
  );
}
