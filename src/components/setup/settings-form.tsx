"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { updateSettings } from "@/lib/api/setup";
import { IndexPatternField } from "./index-pattern-field";
import { SwitchRow } from "./switch";
import { useRun } from "./use-run";

export type SettingsValues = {
  indexPattern: string;
  sequenceScope: "EDITION" | "CATEGORY";
  rankingMode: "STANDARD" | "DENSE";
  formatThreshold: number;
  participationCertsForAbsent: boolean;
  publicResultsEnabled: boolean;
};

export type SettingsSection = "index" | "ranking";

/** Edits edition settings. `sections` lets the wizard split it across steps; saves always send the full value set. */
export function SettingsForm({
  editionId, year, initial, sections = ["index", "ranking"], submitLabel, onSaved, secondary,
}: {
  editionId: string;
  year: number;
  initial: SettingsValues;
  sections?: SettingsSection[];
  submitLabel?: string;
  onSaved?: (v: SettingsValues) => void;
  secondary?: React.ReactNode;
}) {
  const t = useTranslations("setup.settings");
  const common = useTranslations("common");
  const [v, setV] = useState<SettingsValues>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { run, pending, message } = useRun();
  const set = <K extends keyof SettingsValues>(k: K, val: SettingsValues[K]) => setV((p) => ({ ...p, [k]: val }));
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);

  return (
    <form
      className="space-y-8"
      onSubmit={(e) => {
        e.preventDefault();
        setErrors({});
        run(
          () => updateSettings(editionId, v),
          () => {
            toast.success(t("saved"));
            onSaved?.(v);
          },
          (r) => (r.fieldErrors ? setErrors(r.fieldErrors) : toast.error(message(r.error))),
        );
      }}
    >
      {sections.includes("index") && (
        <section className="space-y-4" aria-labelledby="sec-index">
          <h2 id="sec-index" className="text-base font-semibold">{t("indexTitle")}</h2>
          <IndexPatternField value={v.indexPattern} onChange={(x) => set("indexPattern", x)} scope={v.sequenceScope} year={year} error={errors.indexPattern ? t("patternInvalid") : undefined} />
          <Field label={t("sequenceScope")} htmlFor="sequenceScope" hint={t("sequenceScopeHint")}>
            <Select id="sequenceScope" className="h-11" value={v.sequenceScope} onChange={(e) => set("sequenceScope", e.target.value as SettingsValues["sequenceScope"])}>
              <option value="CATEGORY">{t("scope.CATEGORY")}</option>
              <option value="EDITION">{t("scope.EDITION")}</option>
            </Select>
          </Field>
        </section>
      )}
      {sections.includes("ranking") && (
        <section className="space-y-4" aria-labelledby="sec-ranking">
          <h2 id="sec-ranking" className="text-base font-semibold">{t("rankingTitle")}</h2>
          <Field label={t("rankingMode")} htmlFor="rankingMode" hint={t(`rankingHint.${v.rankingMode}`)}>
            <Select id="rankingMode" className="h-11" value={v.rankingMode} onChange={(e) => set("rankingMode", e.target.value as SettingsValues["rankingMode"])}>
              <option value="STANDARD">{t("ranking.STANDARD")}</option>
              <option value="DENSE">{t("ranking.DENSE")}</option>
            </Select>
          </Field>
          <Field label={t("formatThreshold")} htmlFor="formatThreshold" required hint={t("formatThresholdHint")} error={errors.formatThreshold ? t("thresholdInvalid") : undefined}>
            <Input id="formatThreshold" className="nums h-11 sm:max-w-40" type="number" inputMode="numeric" min={1} value={v.formatThreshold} onChange={(e) => set("formatThreshold", Number(e.target.value))} />
          </Field>
          <div className="divide-y divide-border rounded-[12px] border border-border px-4">
            <SwitchRow id="absentCerts" label={t("absentCerts")} hint={t("absentCertsHint")} checked={v.participationCertsForAbsent} onChange={(x) => set("participationCertsForAbsent", x)} />
            <SwitchRow id="publicResults" label={t("publicResults")} hint={t("publicResultsHint")} checked={v.publicResultsEnabled} onChange={(x) => set("publicResultsEnabled", x)} />
          </div>
        </section>
      )}
      <div className="mac-form-end flex flex-wrap items-center gap-2">
        {secondary}
        <Button type="submit" size="lg" loading={pending} disabled={!dirty && !submitLabel}>
          {!submitLabel && !dirty ? <Check /> : null}
          {submitLabel ?? common("save")}
        </Button>
      </div>
    </form>
  );
}
