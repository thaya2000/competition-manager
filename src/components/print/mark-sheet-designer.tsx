"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Check, ImagePlus, Maximize2, RotateCcw, Trash2 } from "lucide-react";
import { PaperPreview, type PreviewCriterion } from "@/components/schemes/preview";
import { SwitchRow } from "@/components/setup/switch";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { apiPost } from "@/lib/api/client";
import { designKey, SheetDesign, useSheetDesign, type SheetOptions } from "./sheet-design";

const DETAILS = ["category", "event", "round", "room", "time", "judge"] as const;
const SIGNATURES = ["judgeSignature", "checkedBy", "signDate"] as const;
const ERRORS = ["tooLong", "logoTooBig", "logoType", "colour"] as const;

/** Shrinks a chosen picture so it stays small inside every sheet. */
export async function toLogo(file: File) {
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

  type Flag = Exclude<keyof SheetOptions, "title" | "footerNote" | "logo" | "colour">;
  const flip = (flag: Flag) => void save({ ...options!, [flag]: !options![flag] });

  /** Equal-sized tiles, so a group reads as a tidy checklist. */
  const tile = (flag: Flag) => {
    const on = options![flag];
    return (
      <button key={flag} type="button" role="switch" aria-checked={on} onClick={() => flip(flag)}
        className={`press flex min-h-11 items-center justify-between gap-2 rounded-[10px] border px-3 text-left text-sm font-medium transition-colors ${on ? "border-primary/40 bg-primary-soft/50 text-foreground" : "border-border text-muted"}`}>
        <span className="min-w-0">{t(`show.${flag}`)}</span>
        <span aria-hidden className={`grid size-5 shrink-0 place-items-center rounded-[6px] border ${on ? "border-primary bg-primary text-white" : "border-border bg-card"}`}>
          {on && <Check className="size-3.5" />}
        </span>
      </button>
    );
  };

  /** A part of the sheet that can be switched off as a whole. */
  const section = (flag: Flag, children: React.ReactNode) => (
    <section className="space-y-2">
      <div className="border-b border-border [&_span]:font-semibold"><SwitchRow id={`show-${flag}`} label={t(`show.${flag}`)} checked={options![flag]} onChange={() => flip(flag)} /></div>
      {options![flag] && children}
    </section>
  );

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto]">
      {/* one panel, in the order the parts appear on the sheet, as tall as the preview */}
      <Card className="@container min-w-0">
        <CardContent className="flex h-full flex-col gap-3 p-3">
          {options && (
            <div className="grid flex-1 content-start gap-x-5 gap-y-3 @2xl:grid-cols-2">
              <div className="space-y-2.5">
                <section className="space-y-2">
                  <h2 className="flex min-h-11 items-center border-b border-border text-sm font-semibold">{t("headerPart")}</h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" variant="secondary" className="h-11 flex-1" onClick={() => file.current?.click()}>
                      {options.logo
                        ? // eslint-disable-next-line @next/next/no-img-element -- a data URL kept with the design
                          <img src={options.logo} alt="" className="h-7 max-w-16 object-contain" />
                        : <ImagePlus aria-hidden />}
                      {t(options.logo ? "changeLogo" : "addLogo")}
                    </Button>
                    {options.logo && <Button type="button" variant="ghost" size="icon" className="size-11 text-danger" onClick={() => void save({ ...options, logo: null })} aria-label={t("removeLogo")} title={t("removeLogo")}><Trash2 aria-hidden /></Button>}
                    <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                      {t("colour")}
                      <input type="color" className="h-11 w-14 cursor-pointer rounded-[10px] border border-border bg-white p-1" value={options.colour ?? "#151833"} onChange={(e) => pick({ ...options, colour: e.target.value })} />
                    </label>
                    {options.colour && <Button type="button" variant="ghost" size="icon" className="size-11" onClick={() => void save({ ...options, colour: null })} aria-label={t("usualColour")} title={t("usualColour")}><RotateCcw aria-hidden /></Button>}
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
                  <div className="grid grid-cols-2 gap-2">{words("title", "en", 60)}{words("title", "ta", 60)}</div>
                  <div className="grid">{tile("venue")}</div>
                </section>
                {section("footer", <div className="grid grid-cols-2 gap-2">{words("footerNote", "en", 200)}{words("footerNote", "ta", 200)}</div>)}
              </div>
              <div className="space-y-2.5">
                {section("details", <div className="grid grid-cols-2 gap-2">{DETAILS.map((d) => tile(d))}</div>)}
                <div className="grid">{tile("remarks")}</div>
                {section("signatures", <div className="grid grid-cols-2 gap-2">{SIGNATURES.map((d) => tile(d))}</div>)}
              </div>
            </div>
          )}
          <div className="mt-auto flex flex-wrap items-end gap-3 border-t border-border pt-2">
            <div className="min-w-64 flex-1"><SheetDesign editionId={editionId} /></div>
            <Button type="button" variant="secondary" className="h-11" onClick={() => setFull(true)}><Maximize2 aria-hidden />{t("fullScreen")}</Button>
          </div>
        </CardContent>
      </Card>

      {/* sized from the screen height, so the whole A4 page is in view */}
      <aside aria-label={t("preview")} className="w-full min-w-0 self-start xl:sticky xl:top-4 xl:w-[max(22rem,calc((100dvh-11rem)*210/297))]">
        <button type="button" onClick={() => setFull(true)} aria-label={t("fullScreen")} className="block w-full cursor-zoom-in overflow-hidden rounded-[10px] border border-border bg-white shadow-md">
          <span className="pointer-events-none block"><PaperPreview criteria={sample} editionName={editionName} editionId={editionId} /></span>
        </button>
      </aside>

      <Dialog open={full} onOpenChange={setFull} title={t("preview")} size="xl" className="max-w-[calc(210mm+2.5rem)]">
        {full && <div className="overflow-hidden rounded-[6px] border border-border bg-white shadow-md"><PaperPreview criteria={sample} editionName={editionName} editionId={editionId} /></div>}
      </Dialog>
    </div>
  );
}
