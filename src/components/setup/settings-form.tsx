"use client";

import { useState } from "react";
import { toast } from "sonner";
import { validateIndexPattern } from "@/domain";
import { useTranslations } from "next-intl";
import { Check, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { updateSettings } from "@/lib/api/setup";
import { IndexPatternField } from "./index-pattern-field";
import { SwitchRow } from "./switch";
import { useRun } from "./use-run";
import { useApi } from "./staff-page";
import { RankingChoice } from "./ranking-choice";

export type SettingsValues = {
  indexPattern: string;
  sequenceScope: "EDITION" | "CATEGORY";
  rankingMode: "STANDARD" | "DENSE";
  formatThreshold: number;
  participationCertsForAbsent: boolean;
  publicResultsEnabled: boolean;
};

export type SettingsSection = "index" | "ranking" | "heats";

/** Edits edition settings. `sections` lets the wizard split it across steps; saves always send the full value set. */
export function SettingsForm({
  editionId, year, initial, sections = ["index", "ranking", "heats"], submitLabel, onSaved, secondary, onChange, busy,
}: {
  /** Without an edition nothing is sent: the values are handed to `onSaved`. */
  editionId?: string;
  year: number;
  initial: SettingsValues;
  sections?: SettingsSection[];
  submitLabel?: string;
  onSaved?: (v: SettingsValues) => void;
  secondary?: React.ReactNode;
  onChange?: (v: SettingsValues) => void;
  busy?: boolean;
}) {
  const t = useTranslations("setup.settings");
  const common = useTranslations("common");
  const [v, setV] = useState<SettingsValues>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { run, pending, message } = useRun();
  const set = <K extends keyof SettingsValues>(k: K, val: SettingsValues[K]) => {
    setV((p) => ({ ...p, [k]: val }));
    onChange?.({ ...v, [k]: val });
  };
  const locks = useApi<{ numbers: boolean; tie: boolean }>(editionId ? `/api/settings/${editionId}/locks` : null).data;
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);

  return (
    <form
      className="space-y-8"
      onSubmit={(e) => {
        e.preventDefault();
        setErrors({});
        if (!editionId) {
          if (validateIndexPattern(v.indexPattern).length === 0) onSaved?.(v);
          return;
        }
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
          {locks?.numbers && <Locked text={t("numbersLocked")} />}
          <fieldset disabled={!!locks?.numbers} className="min-w-0 disabled:opacity-70">
            <IndexPatternField value={v.indexPattern} onChange={(x) => set("indexPattern", x)} scope={v.sequenceScope} onScope={(x) => set("sequenceScope", x)} year={year} error={errors.indexPattern ? t("patternInvalid") : undefined} />
          </fieldset>
        </section>
      )}
      {sections.includes("ranking") && (
        <section className="space-y-4" aria-labelledby="sec-ranking">
          <h2 id="sec-ranking" className="text-base font-semibold">{t("rankingTitle")}</h2>
          {locks?.tie && <Locked text={t("tieLocked")} />}
          <fieldset disabled={!!locks?.tie} className="min-w-0 disabled:opacity-70">
            <RankingChoice value={v.rankingMode} onChange={(x) => set("rankingMode", x)} />
          </fieldset>
          {sections.includes("heats") && (
            <Field label={t("formatThreshold")} htmlFor="formatThreshold" required hint={t("formatThresholdHint")} error={errors.formatThreshold ? t("thresholdInvalid") : undefined}>
              <Input id="formatThreshold" className="nums h-11 sm:max-w-40" type="number" inputMode="numeric" min={1} value={v.formatThreshold} onChange={(e) => set("formatThreshold", Number(e.target.value))} />
            </Field>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-[16px] border border-border bg-card px-4">
              <SwitchRow id="absentCerts" label={t("absentCerts")} hint={t("absentCertsHint")} checked={v.participationCertsForAbsent} onChange={(x) => set("participationCertsForAbsent", x)} />
            </div>
            <div className="rounded-[16px] border border-border bg-card px-4">
              <SwitchRow id="publicResults" label={t("publicResults")} hint={t("publicResultsHint")} checked={v.publicResultsEnabled} onChange={(x) => set("publicResultsEnabled", x)} />
            </div>
          </div>
        </section>
      )}
      <div className="mac-form-end flex flex-wrap items-center gap-2">
        {secondary}
        <Button type="submit" size="lg" loading={pending || busy} disabled={!dirty && !submitLabel}>
          {!submitLabel && !dirty ? <Check /> : null}
          {submitLabel ?? common("save")}
        </Button>
      </div>
    </form>
  );
}

/** Why a choice below can only be looked at. */
function Locked({ text }: { text: string }) {
  return (
    <p className="flex items-center gap-2 rounded-[12px] bg-info-soft px-4 py-3 text-sm text-info">
      <Lock className="size-4 shrink-0" aria-hidden /> {text}
    </p>
  );
}
