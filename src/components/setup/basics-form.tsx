"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { createEdition, updateEdition } from "@/lib/api/setup";
import { ImageField } from "./image-field";
import { useRun } from "./use-run";

export type BasicsDefaults = {
  year: number;
  name: string;
  nameTa: string | null;
  startDate: string; // yyyy-mm-dd or ""
  endDate: string;
  venue: string | null;
  logoUrl: string | null;
  avatarUrl: string | null;
  memorialText: string | null;
  memorialTextTa: string | null;
};

/** Create (no editionId) or edit the basic facts of an edition, including its pictures. */
export function BasicsForm({
  editionId, defaults, submitLabel, onSaved, secondary, compact, copyPictures, onDraft, rejected,
}: {
  editionId?: string;
  /** Keep the form for later instead of saving it. Returns field errors to show, if any. */
  onDraft?: (form: FormData) => Record<string, string> | null;
  /** Errors the server gave when the kept form was finally sent. */
  rejected?: Record<string, string>;
  defaults: BasicsDefaults;
  submitLabel: string;
  onSaved: (id: string) => void;
  secondary?: React.ReactNode;
  /** For a first fill: names side by side, memorial and pictures closed. */
  compact?: boolean;
  /** Pictures of an earlier edition to start a new one with. */
  copyPictures?: { logoUrl: string | null; avatarUrl: string | null };
}) {
  const t = useTranslations("setup.basics");
  const errs = useTranslations("setup.errors");
  const { run, pending, message } = useRun();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const shown = { ...rejected, ...errors };
  const fe = (k: string) => (shown[k] ? (errs.has(shown[k]) ? errs(shown[k]) : errs("invalid")) : undefined);

  return (
    <form
      className={cn("mac-form space-y-3", compact && "mac-compact")}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setErrors({});
        if (onDraft) {
          const problems = onDraft(fd);
          if (problems) setErrors(problems);
          return;
        }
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
      <div className={cn("grid gap-3 sm:grid-cols-[6rem_1fr]", compact && "lg:grid-cols-[6rem_1fr_1fr]")}>
        <Field label={t("year")} htmlFor="year" required error={fe("year")}>
          <Input id="year" name="year" type="number" inputMode="numeric" className="nums" defaultValue={defaults.year} required aria-invalid={!!errors.year} aria-describedby={errors.year ? "year-error" : undefined} />
        </Field>
        <Field label={t("name")} htmlFor="name" required error={fe("name")}>
          <Input id="name" name="name" className="h-10 pointer-coarse:h-11" defaultValue={defaults.name} required maxLength={120} aria-invalid={!!errors.name} aria-describedby={errors.name ? "name-error" : undefined} />
        </Field>
      <div className={cn("sm:col-start-2", compact && "lg:col-start-auto")}>
      <Field label={t("nameTa")} htmlFor="nameTa" hint={t("nameTaHint")} error={fe("nameTa")}>
        <Input id="nameTa" name="nameTa" lang="ta" className="h-10 pointer-coarse:h-11" defaultValue={defaults.nameTa ?? ""} maxLength={120} />
      </Field>
      </div>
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
      <Optional closed={compact && !errors.memorialText && !errors.logo && !errors.avatar} label={t("optional")} wrap={!!compact}>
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
      </fieldset>
      <fieldset className="mac-section">
      <legend>{t("section.pictures")}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <ImageField name="logo" removeName="removeLogo" label={t("logo")} hint={t("logoHint")} alt={t("logoAlt")} current={defaults.logoUrl} copy={copyPictures?.logoUrl} error={fe("logo")} circle />
        <ImageField name="avatar" removeName="removeAvatar" label={t("avatar")} hint={t("avatarHint")} alt={t("avatarAlt")} current={defaults.avatarUrl} copy={copyPictures?.avatarUrl} error={fe("avatar")} round />
      </div>
      </fieldset>
      </Optional>
      <div className="mac-actions flex flex-wrap items-center justify-end gap-2">
        {secondary}
        <Button type="submit" size="lg" loading={pending}>{submitLabel}</Button>
      </div>
    </form>
  );
}

/** The fields stay in the form while closed, so they are sent either way. */
function Optional({ wrap, closed, label, children }: { wrap: boolean; closed?: boolean; label: string; children: React.ReactNode }) {
  if (!wrap) return <>{children}</>;
  return (
    <details className="mac-section mac-more" open={!closed || undefined}>
      <summary>{label}<ChevronDown className="size-4 text-muted" aria-hidden /></summary>
      {children}
    </details>
  );
}
