"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, Copy, Flag, Hash, PartyPopper, PencilLine, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { CloneSource } from "@/lib/api/setup-types";
import { BasicsForm } from "./basics-form";
import type { EditionRow } from "@/lib/api/setup-types";
import { Stepper } from "@/components/stepper";
import { PageSkeleton } from "@/components/skeletons";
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

export function EditionWizard({ sources, locale, defaultYear, previous, editions }: { sources: CloneSource[]; locale: string; defaultYear: number; previous?: EditionRow; editions: EditionRow[] }) {
  const t = useTranslations("setup.wizard");
  const router = useRouter();
  const [step, setStep] = useState<Step>("basics");
  const [editionId, setEditionId] = useState<string | null>(null);
  const [settings, setSettings] = useState<SettingsValues>(DEFAULT_SETTINGS);
  const idx = STEPS.indexOf(step);
  // Going back shows what was saved, so saving again changes it instead of making a second edition.
  const saved = editions.find((e) => e.id === editionId);
  // Copying fills an empty edition only, so it is offered once.
  const [copied, setCopied] = useState(false);
  // "Same as last time": everything that repeats yearly; the dates are left for the person.
  const [last, setLast] = useState<EditionRow | null>(null);
  const moved = (s: string) => (last ? s.replaceAll(String(last.year), String(defaultYear)) : s);

  // A new step starts from its path and heading, wherever the last button was.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step !== "basics") top.current?.scrollIntoView({ block: "start" });
  }, [step]);

  return (
    <div ref={top} className="scroll-mt-24">
      <Stepper current={idx} onStepClick={(i) => setStep(STEPS[i])} steps={STEPS.map((key) => ({ key, label: t(`step.${key}`), icon: ICONS[key] }))} />
      {idx > 0 && (
        <Button type="button" variant="ghost" size="lg" className="mt-1" onClick={() => setStep(STEPS[idx - 1])}>
          <ArrowLeft /> {t("back")}
        </Button>
      )}
      <h1 className="mb-4 mt-4 text-center text-[1.6rem] font-semibold tracking-tight sm:text-[1.9rem]">{t(`heading.${step}`)}</h1>

      {step === "basics" && editionId && !saved ? (
        <PageSkeleton />
      ) : step === "basics" ? (
            <>
            {previous && !editionId && !last && (
              <div className="mb-3 flex justify-center">
                <Button type="button" variant="secondary" size="lg" className="max-w-full rounded-full" onClick={() => setLast(previous)}>
                  <Copy /> <span className="truncate">{t("fillFrom", { name: locale === "ta" && previous.nameTa ? previous.nameTa : previous.name })}</span>
                </Button>
              </div>
            )}
            {last && <p role="status" className="mb-3 text-center text-sm text-success">{t("filled")}</p>}
            <BasicsForm
              key={saved?.id ?? last?.id ?? "blank"}
              compact
              copyPictures={last ?? undefined}
              editionId={editionId ?? undefined}
              defaults={saved ? { ...saved, startDate: saved.startDate ?? "", endDate: saved.endDate ?? "" } : { year: defaultYear, name: moved(last?.name ?? ""), nameTa: last?.nameTa ? moved(last.nameTa) : null, startDate: "", endDate: "", venue: last?.venue ?? null, logoUrl: null, avatarUrl: null, memorialText: last?.memorialText ?? null, memorialTextTa: last?.memorialTextTa ?? null }}
              submitLabel={t("continue")}
              onSaved={(id) => {
                setEditionId(id);
                setStep("clone");
              }}
              secondary={<Button type="button" variant="ghost" size="lg" onClick={() => router.push("/setup/edition")}>{t("cancel")}</Button>}
            />
            </>
      ) : (
        <Card className="mac-journey">
          <CardContent className="p-3 sm:p-4">
            {step === "clone" && editionId && (copied ? (
              <div className="flex flex-col items-center gap-4 py-6 text-center">
                <p className="text-sm text-muted">{t("alreadyCopied")}</p>
                <Button size="lg" onClick={() => setStep("index")}>{t("continue")}</Button>
              </div>
            ) : (
              <CloneStep targetId={editionId} sources={sources.filter((x) => x.id !== editionId)} locale={locale} onDone={() => { setCopied(true); setStep("index"); }} onSkip={() => setStep("index")} />
            ))}
            {step === "index" && editionId && (
              <SettingsForm
                editionId={editionId}
                year={saved?.year ?? defaultYear}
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
                year={saved?.year ?? defaultYear}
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
