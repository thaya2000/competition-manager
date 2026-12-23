"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, PartyPopper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { CloneSource } from "@/lib/api/setup-types";
import { BasicsForm } from "./basics-form";
import { CloneStep } from "./clone-step";
import { SettingsForm, type SettingsValues } from "./settings-form";

const STEPS = ["basics", "clone", "index", "ranking", "done"] as const;
type Step = (typeof STEPS)[number];

const DEFAULT_SETTINGS: SettingsValues = {
  indexPattern: "{YY}-{CAT}-{SEQ:4}",
  sequenceScope: "CATEGORY",
  rankingMode: "STANDARD",
  formatThreshold: 25,
  participationCertsForAbsent: false,
  publicResultsEnabled: false,
};

export function EditionWizard({ sources, locale, defaultYear }: { sources: CloneSource[]; locale: string; defaultYear: number }) {
  const t = useTranslations("setup.wizard");
  const router = useRouter();
  const [step, setStep] = useState<Step>("basics");
  const [editionId, setEditionId] = useState<string | null>(null);
  const [settings, setSettings] = useState<SettingsValues>(DEFAULT_SETTINGS);
  const idx = STEPS.indexOf(step);

  return (
    <div>
      <ol className="mac-pane mac-steps mb-5 flex items-center gap-2" aria-label={t("progress")}>
        {STEPS.map((s, i) => (
          <li key={s} className="flex flex-auto items-center gap-2 last:flex-none" aria-current={i === idx ? "step" : undefined}>
            <span
              className={`nums flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                i < idx ? "bg-primary text-primary-fg" : i === idx ? "bg-primary-soft text-primary ring-2 ring-primary" : "bg-border/60 text-muted"
              }`}
            >
              {i < idx ? <Check className="size-4" aria-hidden /> : i + 1}
            </span>
            <span className={`hidden whitespace-nowrap text-sm lg:block ${i === idx ? "font-semibold" : "text-muted"}`}>{t(`step.${s}`)}</span>
            {i < STEPS.length - 1 && <span className={`h-0.5 min-w-4 flex-1 rounded-full ${i < idx ? "bg-primary" : "bg-border"}`} aria-hidden />}
          </li>
        ))}
      </ol>
      <p className="mb-3 text-sm font-medium text-muted lg:hidden">{t("stepOf", { n: idx + 1, total: STEPS.length, name: t(`step.${step}`) })}</p>

      <Card>
        <CardContent className="p-3 sm:p-4">
          {step === "basics" && (
            <BasicsForm
              editionId={editionId ?? undefined}
              defaults={{ year: defaultYear, name: "", nameTa: null, startDate: "", endDate: "", venue: null, logoUrl: null, avatarUrl: null, memorialText: null, memorialTextTa: null }}
              submitLabel={t("continue")}
              onSaved={(id) => {
                setEditionId(id);
                setStep("clone");
              }}
              secondary={<Button type="button" variant="ghost" size="lg" onClick={() => router.push("/setup/edition")}>{t("cancel")}</Button>}
            />
          )}
          {step === "clone" && editionId && (
            <CloneStep targetId={editionId} sources={sources} locale={locale} onDone={() => setStep("index")} onSkip={() => setStep("index")} />
          )}
          {step === "index" && editionId && (
            <SettingsForm
              editionId={editionId}
              year={defaultYear}
              initial={settings}
              sections={["index"]}
              submitLabel={t("continue")}
              onSaved={(v) => {
                setSettings(v);
                setStep("ranking");
              }}
            />
          )}
          {step === "ranking" && editionId && (
            <SettingsForm
              editionId={editionId}
              year={defaultYear}
              initial={settings}
              sections={["ranking"]}
              submitLabel={t("finish")}
              onSaved={(v) => {
                setSettings(v);
                setStep("done");
              }}
            />
          )}
          {step === "done" && editionId && (
            <div className="flex flex-col items-center py-6 text-center">
              <div className="mb-4 flex size-16 items-center justify-center rounded-full bg-success-soft text-success"><PartyPopper className="size-7" aria-hidden /></div>
              <h2 className="text-xl font-semibold">{t("doneTitle")}</h2>
              <p className="mt-1 max-w-md text-sm text-muted">{t("doneDesc")}</p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <Button asChild size="lg"><Link href="/setup/categories">{t("nextCategories")}</Link></Button>
                <Button asChild variant="secondary" size="lg"><Link href="/setup/edition">{t("backToEditions")}</Link></Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
