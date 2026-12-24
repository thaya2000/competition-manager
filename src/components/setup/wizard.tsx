"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { ArrowLeft, Copy, Flag, Hash, PartyPopper, PencilLine, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { CloneSource } from "@/lib/api/setup-types";
import { BasicsForm } from "./basics-form";
import type { EditionRow } from "@/lib/api/setup-types";
import { Stepper } from "@/components/stepper";
import { CloneStep, type CloneChoice } from "./clone-step";
import { createEdition } from "@/lib/api/setup";
import { useRun } from "./use-run";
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
  const [settings, setSettings] = useState<SettingsValues>(DEFAULT_SETTINGS);
  // Nothing is saved until Finish: each step only keeps what was chosen.
  const [basics, setBasics] = useState<FormData | null>(null);
  const [clone, setClone] = useState<CloneChoice | null>(null);
  const [rejected, setRejected] = useState<Record<string, string>>({});
  const { run, pending, message } = useRun();
  const idx = STEPS.indexOf(step);
  const year = Number(basics?.get("year") ?? defaultYear);
  // "Same as last time": everything that repeats yearly; the dates are left for the person.
  const [last, setLast] = useState<EditionRow | null>(null);
  const finish = (chosen: SettingsValues) => {
    const form = new FormData();
    basics?.forEach((value, key) => form.append(key, value));
    form.set("settings", JSON.stringify(chosen));
    if (clone) form.set("clone", JSON.stringify(clone));
    run(
      () => createEdition(form),
      () => setStep("done"),
      (r) => {
        toast.error(message(r.error));
        if (r.fieldErrors) {
          setRejected(r.fieldErrors);
          setStep(r.fieldErrors.indexPattern ? "index" : "basics");
        }
      },
    );
  };
  const moved = (s: string) => (last ? s.replaceAll(String(last.year), String(defaultYear)) : s);

  // A new step starts from its path and heading, wherever the last button was.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step !== "basics") top.current?.scrollIntoView({ block: "start" });
  }, [step]);

  return (
    <div ref={top} className="scroll-mt-24">
      <Stepper current={idx} onStepClick={step === "done" ? undefined : (i) => setStep(STEPS[i])} steps={STEPS.map((key) => ({ key, label: t(`step.${key}`), icon: ICONS[key] }))} />
      {idx > 0 && step !== "done" && (
        <Button type="button" variant="ghost" size="lg" className="mt-1" onClick={() => setStep(STEPS[idx - 1])}>
          <ArrowLeft /> {t("back")}
        </Button>
      )}
      <h1 className="mb-4 mt-4 text-center text-[1.6rem] font-semibold tracking-tight sm:text-[1.9rem]">{t(`heading.${step}`)}</h1>

      {/* Stays in the page while hidden, so going back finds every field and chosen picture. */}
      {step !== "done" && (
            <div hidden={step !== "basics"}>
            {previous && !last && !basics && (
              <div className="mb-3 flex justify-center">
                <Button type="button" variant="secondary" size="lg" className="max-w-full rounded-full" onClick={() => setLast(previous)}>
                  <Copy /> <span className="truncate">{t("fillFrom", { name: locale === "ta" && previous.nameTa ? previous.nameTa : previous.name })}</span>
                </Button>
              </div>
            )}
            {last && <p role="status" className="mb-3 text-center text-sm text-success">{t("filled")}</p>}
            <BasicsForm
              key={last?.id ?? "blank"}
              compact
              copyPictures={last ?? undefined}
              defaults={{ year: defaultYear, name: moved(last?.name ?? ""), nameTa: last?.nameTa ? moved(last.nameTa) : null, startDate: "", endDate: "", venue: last?.venue ?? null, logoUrl: null, avatarUrl: null, memorialText: last?.memorialText ?? null, memorialTextTa: last?.memorialTextTa ?? null }}
              submitLabel={t("continue")}
              rejected={rejected}
              onDraft={(form) => {
                if (editions.some((e) => e.year === Number(form.get("year")))) return { year: "yearTaken" };
                setRejected({});
                setBasics(form);
                setStep("clone");
                return null;
              }}
              onSaved={() => {}}
              secondary={<Button type="button" variant="ghost" size="lg" onClick={() => router.push("/setup/edition")}>{t("cancel")}</Button>}
            />
            </div>
      )}
      {step !== "basics" && (
        <Card className="mac-journey">
          <CardContent className="p-3 sm:p-4">
            {step === "clone" && (
              <CloneStep choice={clone} sources={sources} locale={locale} onDone={(c) => { setClone(c); setStep("index"); }} onSkip={() => { setClone(null); setStep("index"); }} />
            )}
            {step === "index" && (
              <SettingsForm year={year} initial={settings} sections={["index"]} submitLabel={t("continue")} onChange={setSettings} onSaved={() => setStep("ranking")} />
            )}
            {step === "ranking" && (
              <SettingsForm year={year} initial={settings} sections={["ranking"]} submitLabel={t("finish")} busy={pending} onChange={setSettings} onSaved={finish} />
            )}
            {step === "done" && (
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
