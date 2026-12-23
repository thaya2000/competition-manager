"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Copy, Flag, Hash, PartyPopper, PencilLine, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { CloneSource } from "@/lib/api/setup-types";
import { BasicsForm } from "./basics-form";
import { Stepper } from "@/components/stepper";
import { CloneStep } from "./clone-step";
import { SettingsForm, type SettingsValues } from "./settings-form";

const STEPS = ["basics", "clone", "index", "ranking", "done"] as const;
type Step = (typeof STEPS)[number];
const ICONS = { basics: PencilLine, clone: Copy, index: Hash, ranking: Trophy, done: Flag };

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

  // A new step starts from its path and heading, wherever the last button was.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step !== "basics") top.current?.scrollIntoView({ block: "start" });
  }, [step]);

  return (
    <div ref={top} className="scroll-mt-24">
      <Stepper current={idx} steps={STEPS.map((key) => ({ key, label: t(`step.${key}`), icon: ICONS[key] }))} />
      <h1 className="mb-4 mt-4 text-center text-[1.6rem] font-semibold tracking-tight sm:text-[1.9rem]">{t(`heading.${step}`)}</h1>

      {step === "basics" ? (
            <BasicsForm
              compact
              editionId={editionId ?? undefined}
              defaults={{ year: defaultYear, name: "", nameTa: null, startDate: "", endDate: "", venue: null, logoUrl: null, avatarUrl: null, memorialText: null, memorialTextTa: null }}
              submitLabel={t("continue")}
              onSaved={(id) => {
                setEditionId(id);
                setStep("clone");
              }}
              secondary={<Button type="button" variant="ghost" size="lg" onClick={() => router.push("/setup/edition")}>{t("cancel")}</Button>}
            />
      ) : (
        <Card className="mac-journey">
          <CardContent className="p-3 sm:p-4">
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
      )}
    </div>
  );
}
