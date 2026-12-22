"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { InfoHint } from "@/components/ui/info-hint";
import { DateField } from "@/components/ui/date-field";
import { createEdition, updateEdition } from "@/lib/api/setup";
import { useRun } from "./use-run";

export type BasicsDefaults = {
  year: number;
  name: string;
  nameTa: string | null;
  startDate: string; // yyyy-mm-dd or ""
  endDate: string;
  venue: string | null;
  logoUrl: string | null;
  memorialText: string | null;
  memorialTextTa: string | null;
};

/** Create (no editionId) or edit the basic facts of an edition, including the logo upload. */
export function BasicsForm({
  editionId, defaults, submitLabel, onSaved, secondary,
}: {
  editionId?: string;
  defaults: BasicsDefaults;
  submitLabel: string;
  onSaved: (id: string) => void;
  secondary?: React.ReactNode;
}) {
  const t = useTranslations("setup.basics");
  const errs = useTranslations("setup.errors");
  const { run, pending, message } = useRun();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<string | null>(defaults.logoUrl);
  const [removeLogo, setRemoveLogo] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const fe = (k: string) => (errors[k] ? (errs.has(errors[k]) ? errs(errors[k]) : errs("invalid")) : undefined);

  return (
    <form
      className="mac-form space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        if (removeLogo) fd.set("removeLogo", "1");
        setErrors({});
        run<{ id?: string }>(
          async () => {
            if (editionId) {
              const r = await updateEdition(editionId, fd);
              return r.ok ? { ok: true, id: editionId } : r;
            }
            return createEdition(fd);
          },
          (r) => onSaved(r.id ?? editionId ?? ""),
          (r) => (r.fieldErrors ? setErrors(r.fieldErrors) : message(r.error) && setErrors({ _: r.error })),
        );
      }}
    >
      {errors._ && <p role="alert" className="rounded-[8px] bg-danger-soft px-3 py-2 text-sm text-danger">{message(errors._)}</p>}
      <fieldset className="mac-section">
      <legend>{t("section.name")}</legend>
      <div className="grid gap-3 sm:grid-cols-[6rem_1fr_1fr]">
        <Field label={t("year")} htmlFor="year" error={fe("year")}>
          <Input id="year" name="year" type="number" inputMode="numeric" className="nums" defaultValue={defaults.year} required aria-invalid={!!errors.year} aria-describedby={errors.year ? "year-error" : undefined} />
        </Field>
        <Field label={t("name")} htmlFor="name" error={fe("name")}>
          <Input id="name" name="name" className="h-10 pointer-coarse:h-11" defaultValue={defaults.name} required maxLength={120} aria-invalid={!!errors.name} aria-describedby={errors.name ? "name-error" : undefined} />
        </Field>
      <Field label={t("nameTa")} htmlFor="nameTa" hint={t("nameTaHint")} error={fe("nameTa")}>
        <Input id="nameTa" name="nameTa" lang="ta" className="h-10 pointer-coarse:h-11" defaultValue={defaults.nameTa ?? ""} maxLength={120} />
      </Field>
      </div>
      </fieldset>
      <fieldset className="mac-section">
      <legend>{t("section.when")}</legend>
      <div className="grid gap-3 sm:grid-cols-[10.5rem_10.5rem_1fr]">
        <Field label={t("startDate")} htmlFor="startDate" error={fe("startDate")}>
          <DateField id="startDate" name="startDate" defaultValue={defaults.startDate} aria-invalid={!!errors.startDate} />
        </Field>
        <Field label={t("endDate")} htmlFor="endDate" error={fe("endDate")}>
          <DateField id="endDate" name="endDate" defaultValue={defaults.endDate} aria-invalid={!!errors.endDate} aria-describedby={errors.endDate ? "endDate-error" : undefined} />
        </Field>
      <Field label={t("venue")} htmlFor="venue" error={fe("venue")}>
        <Input id="venue" name="venue" className="h-10 pointer-coarse:h-11" defaultValue={defaults.venue ?? ""} maxLength={200} />
      </Field>
      </div>
      </fieldset>
      <fieldset className="mac-section">
      <legend>{t("section.memorial")}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("memorialText")} htmlFor="memorialText" hint={t("memorialTextHint")} error={fe("memorialText")}>
          <Textarea className="min-h-16" id="memorialText" name="memorialText" defaultValue={defaults.memorialText ?? ""} maxLength={300} />
        </Field>
        <Field label={t("memorialTextTa")} htmlFor="memorialTextTa" error={fe("memorialTextTa")}>
          <Textarea className="min-h-16" id="memorialTextTa" name="memorialTextTa" lang="ta" defaultValue={defaults.memorialTextTa ?? ""} maxLength={300} />
        </Field>
      </div>
      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-sm font-medium">{t("logo")} <InfoHint>{t("logoHint")}</InfoHint></p>
        <div className="flex items-center gap-4">
          <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-dashed border-border bg-primary-soft text-muted">
            {preview && !removeLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt={t("logoAlt")} className="size-full object-contain" />
            ) : (
              <ImagePlus className="size-6" aria-hidden />
            )}
          </div>
          <div className="min-w-0 space-y-2">
            <input
              ref={fileRef}
              id="logo"
              name="logo"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setPreview(URL.createObjectURL(f));
                  setRemoveLogo(false);
                }
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}>{t("chooseLogo")}</Button>
              {preview && !removeLogo && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setRemoveLogo(true);
                    if (fileRef.current) fileRef.current.value = "";
                  }}
                >
                  <X /> {t("removeLogo")}
                </Button>
              )}
            </div>
            {errors.logo && <p className="text-xs text-danger" role="alert">{fe("logo")}</p>}
          </div>
        </div>
      </div>
      </fieldset>
      <div className="mac-actions flex flex-wrap items-center justify-end gap-2">
        {secondary}
        <Button type="submit" size="lg" loading={pending}>{submitLabel}</Button>
      </div>
    </form>
  );
}
