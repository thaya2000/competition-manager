"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { ageMode, ageProblem, formatAge, parseAge, type AgeMode, type AgeRange } from "@/domain/age-range";
import { createCategory, updateCategory } from "@/lib/api/setup";
import { createCompetition, updateCompetition } from "@/lib/api/setup";
import { AgeField } from "./age-field";
import type { ActionResult } from "./schemas";
import { useRun } from "./use-run";

function useFieldError() {
  const errs = useTranslations("setup.errors");
  return (e?: string) => (e ? (errs.has(e) ? errs(e) : errs("invalid")) : undefined);
}

type Names = { code: string; name: string; nameTa: string };

export function CategoryDialog({
  open, onOpenChange, editionId, category, onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editionId: string;
  category?: { id: string; code: string; name: string; nameTa: string | null; description: string | null };
  onSaved: (id: string) => void;
}) {
  const t = useTranslations("setup.categories");
  const common = useTranslations("common");
  const fe = useFieldError();
  const { run, pending, message } = useRun();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [v, setV] = useState({ code: category?.code ?? "", name: category?.name ?? "", nameTa: category?.nameTa ?? "", description: category?.description ?? "" });
  const [age, setAge] = useState<AgeRange>(() => parseAge(category?.description) ?? { from: null, to: null });
  const [mode, setMode] = useState<AgeMode>(() => ageMode(age));
  const [ageEdited, setAgeEdited] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((p) => ({ ...p, [k]: e.target.value }));

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={category ? t("editTitle") : t("addTitle")}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>{common("cancel")}</Button>
          <Button
            type="submit"
            form="category-form"
            loading={pending}
          >
            {common("save")}
          </Button>
        </>
      }
    >
      <form
        id="category-form"
        className="space-y-4 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          setErrors({});
          if (ageProblem(mode, age)) return;
          // An older written note stays as it is until the ages are changed.
          const body = ageEdited ? { ...v, description: formatAge(age) } : v;
          run<{ id?: string }>(
            async (): Promise<ActionResult<{ id?: string }>> => {
              if (category) {
                const r = await updateCategory(category.id, body);
                return r.ok ? { ok: true, id: category.id } : r;
              }
              return createCategory(editionId, body);
            },
            (r) => {
              onSaved(r.id ?? category?.id ?? "");
              onOpenChange(false);
            },
            (r) => (r.fieldErrors ? setErrors(r.fieldErrors) : setErrors({ _: r.error })),
          );
        }}
      >
        {errors._ && <p role="alert" className="rounded-[8px] bg-danger-soft px-3 py-2 text-sm text-danger">{message(errors._)}</p>}
        <div className="grid grid-cols-[7rem_1fr] items-start gap-3">
          <Field label={t("code")} htmlFor="cat-code" error={fe(errors.code)} hint={t("formHint")}>
            <Input id="cat-code" placeholder={t("codeAuto")} className="h-11 font-mono uppercase placeholder:font-sans placeholder:normal-case" value={v.code} onChange={set("code")} maxLength={12} autoCapitalize="characters" aria-invalid={!!errors.code} aria-describedby={errors.code ? "cat-code-error" : undefined} />
          </Field>
          <Field label={t("name")} htmlFor="cat-name" required error={fe(errors.name)}>
            <Input id="cat-name" className="h-11" value={v.name} onChange={set("name")} maxLength={120} required />
          </Field>
        </div>
        <Field label={t("nameTa")} htmlFor="cat-nameTa">
          <Input id="cat-nameTa" lang="ta" className="h-11" value={v.nameTa} onChange={set("nameTa")} maxLength={120} />
        </Field>
        <AgeField mode={mode} onMode={setMode} value={age} note={parseAge(v.description) ? "" : v.description} onChange={(next) => { setAge(next); setAgeEdited(true); }} />
      </form>
    </Dialog>
  );
}

export type SchemeOption = { id: string; name: string; nameTa: string | null };

export function CompetitionDialog({
  open, onOpenChange, categoryId, schemes, locale, competition, onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  categoryId: string;
  schemes: SchemeOption[];
  locale: string;
  competition?: { id: string; code: string; name: string; nameTa: string | null; description: string | null; winnerPlaces: number; defaultJudges: number; markingSchemeId: string };
  onSaved: () => void;
}) {
  const t = useTranslations("setup.competitions");
  const common = useTranslations("common");
  const fe = useFieldError();
  const { run, pending, message } = useRun();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [v, setV] = useState({
    code: competition?.code ?? "",
    name: competition?.name ?? "",
    nameTa: competition?.nameTa ?? "",
    description: competition?.description ?? "",
    markingSchemeId: competition?.markingSchemeId ?? schemes[0]?.id ?? "",
    winnerPlaces: competition?.winnerPlaces ?? 3,
    defaultJudges: competition?.defaultJudges ?? 3,
  });
  const text = (k: keyof Names | "description") => (e: React.ChangeEvent<HTMLInputElement>) => setV((p) => ({ ...p, [k]: e.target.value }));
  const num = (k: "winnerPlaces" | "defaultJudges") => (e: React.ChangeEvent<HTMLInputElement>) => setV((p) => ({ ...p, [k]: Number(e.target.value) }));

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={competition ? t("editTitle") : t("addTitle")}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>{common("cancel")}</Button>
          <Button type="submit" form="competition-form" loading={pending} disabled={schemes.length === 0}>{common("save")}</Button>
        </>
      }
    >
      <form
        id="competition-form"
        className="space-y-4 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          setErrors({});
          run(
            () => (competition ? updateCompetition(competition.id, v) : createCompetition(categoryId, v)),
            () => {
              onSaved();
              onOpenChange(false);
            },
            (r) => (r.fieldErrors ? setErrors(r.fieldErrors) : setErrors({ _: r.error })),
          );
        }}
      >
        {errors._ && <p role="alert" className="rounded-[8px] bg-danger-soft px-3 py-2 text-sm text-danger">{message(errors._)}</p>}
        {schemes.length === 0 && (
          <p className="rounded-[12px] bg-warning-soft px-4 py-3 text-sm text-warning">
            {t("noSchemes")} <Link href="/setup/schemes" className="font-semibold underline">{t("createScheme")}</Link>
          </p>
        )}
        <div className="grid grid-cols-[7rem_1fr] items-start gap-3">
          <Field label={t("code")} htmlFor="comp-code" error={fe(errors.code)}>
            <Input id="comp-code" placeholder={t("codeAuto")} className="h-11 font-mono uppercase placeholder:font-sans placeholder:normal-case" value={v.code} onChange={text("code")} maxLength={12} autoCapitalize="characters" aria-invalid={!!errors.code} aria-describedby={errors.code ? "comp-code-error" : undefined} />
          </Field>
          <Field label={t("name")} htmlFor="comp-name" required error={fe(errors.name)}>
            <Input id="comp-name" className="h-11" value={v.name} onChange={text("name")} maxLength={120} required />
          </Field>
        </div>
        <Field label={t("nameTa")} htmlFor="comp-nameTa">
          <Input id="comp-nameTa" lang="ta" className="h-11" value={v.nameTa} onChange={text("nameTa")} maxLength={120} />
        </Field>
        <Field label={t("scheme")} htmlFor="comp-scheme" required error={fe(errors.markingSchemeId)}>
          <Select id="comp-scheme" className="h-11" value={v.markingSchemeId} onChange={(e) => setV((p) => ({ ...p, markingSchemeId: e.target.value }))} required>
            {schemes.map((s) => (
              <option key={s.id} value={s.id}>{locale === "ta" && s.nameTa ? s.nameTa : s.name}</option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("winnerPlaces")} htmlFor="comp-places" required hint={t("winnerPlacesHint")} error={fe(errors.winnerPlaces)}>
            <Input id="comp-places" type="number" inputMode="numeric" min={1} max={10} className="nums h-11" value={v.winnerPlaces} onChange={num("winnerPlaces")} required />
          </Field>
          <Field label={t("defaultJudges")} htmlFor="comp-judges" required hint={t("defaultJudgesHint")} error={fe(errors.defaultJudges)}>
            <Input id="comp-judges" type="number" inputMode="numeric" min={1} max={15} className="nums h-11" value={v.defaultJudges} onChange={num("defaultJudges")} required />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}
