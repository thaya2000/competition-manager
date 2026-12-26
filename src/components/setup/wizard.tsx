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
import { PageSkeleton } from "@/components/skeletons";
import { clearDraft, loadDraft, saveDraft } from "@/lib/draft";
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

const DRAFT = "new-edition";
type Draft = { step: Step; passed: boolean; fields: [string, FormDataEntryValue][]; clone: CloneChoice | null; settings: SettingsValues };
type Props = { sources: CloneSource[]; locale: string; defaultYear: number; previous?: EditionRow; editions: EditionRow[] };

const toForm = (fields: Draft["fields"]) => {
  const form = new FormData();
  for (const [key, value] of fields) form.append(key, value);
  return form;
};
/** The basics form, if anything worth keeping has been put in it. An untouched file input is an empty file. */
const typed = (form: HTMLFormElement) => {
  const fields = [...new FormData(form)].filter(([, v]) => typeof v === "string" || v.size > 0);
  return fields.some(([k, v]) => k !== "year" && v !== "") ? fields : null;
};

/** Brings back an unfinished edition before the steps are shown. */
export function EditionWizard(props: Props) {
  const [draft, setDraft] = useState<{ value?: Draft; round: number } | null>(null);
  useEffect(() => {
    void loadDraft<Draft>(DRAFT).then((value) => setDraft({ value, round: 0 }));
  }, []);
  if (!draft) return <PageSkeleton />;
  return <Steps key={draft.round} {...props} draft={draft.value} onStartOver={() => void clearDraft(DRAFT).then(() => setDraft({ round: draft.round + 1 }))} />;
}

function Steps({ sources, locale, defaultYear, previous, editions, draft, onStartOver }: Props & { draft?: Draft; onStartOver: () => void }) {
  const t = useTranslations("setup.wizard");
  const router = useRouter();
  const [step, setStep] = useState<Step>(draft?.step ?? "basics");
  const [settings, setSettings] = useState<SettingsValues>(draft?.settings ?? DEFAULT_SETTINGS);
  // Nothing is saved until Finish: each step only keeps what was chosen.
  const [basics, setBasics] = useState<FormData | null>(() => (draft?.passed ? toForm(draft.fields) : null));
  const [clone, setClone] = useState<CloneChoice | null>(draft?.clone ?? null);
  // What the basics form held last, and what it starts from after a refresh.
  const fields = useRef<Draft["fields"] | null>(draft?.fields ?? null);
  const [restored] = useState(() => {
    if (!draft) return null;
    const values = new Map(draft.fields);
    const text = (k: string) => String(values.get(k) ?? "");
    const picture = (k: string) => { const f = values.get(k); return f instanceof Blob ? URL.createObjectURL(f) : null; };
    return {
      defaults: { year: Number(text("year")) || defaultYear, name: text("name"), nameTa: text("nameTa"), startDate: text("startDate"), endDate: text("endDate"), venue: text("venue"), logoUrl: null, avatarUrl: null, memorialText: text("memorialText"), memorialTextTa: text("memorialTextTa") },
      pictures: { logoUrl: picture("logo"), avatarUrl: picture("avatar") },
    };
  });
  // Set once the draft is finished with, so a late event cannot write it back.
  const closed = useRef(false);
  const keep = () => {
    if (closed.current || step === "done" || !fields.current) return;
    void saveDraft(DRAFT, { step, passed: !!basics, fields: fields.current, clone, settings } satisfies Draft);
  };
  const latest = useRef(keep);
  useEffect(() => {
    latest.current = keep;
    keep();
  });
  const form = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // A moment after any typing or choosing, once the fields hold the new value.
  const remember = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = form.current?.querySelector("form");
      const next = el && typed(el);
      if (next) fields.current = next;
      latest.current();
    }, 400);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const forget = () => {
    closed.current = true;
    return clearDraft(DRAFT);
  };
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
      () => { void forget(); setStep("done"); },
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
      <Stepper className="mac-dotted" current={idx} onStepClick={step === "done" ? undefined : (i) => setStep(STEPS[i])} steps={STEPS.map((key) => ({ key, label: t(`step.${key}`), icon: ICONS[key] }))} />
      {idx > 0 && step !== "done" && (
        <Button type="button" variant="ghost" size="lg" className="mt-1" onClick={() => setStep(STEPS[idx - 1])}>
          <ArrowLeft /> {t("back")}
        </Button>
      )}
      {restored && step !== "done" && (
        <p role="status" className="mt-2 flex flex-wrap items-center justify-center gap-x-2 text-sm text-success">
          {t("restored")} <Button type="button" variant="ghost" onClick={() => { closed.current = true; onStartOver(); }}>{t("startOver")}</Button>
        </p>
      )}
      <h1 className="mb-4 mt-4 text-center text-[1.6rem] font-semibold tracking-tight sm:text-[1.9rem]">{t(`heading.${step}`)}</h1>

      {/* Stays in the page while hidden, so going back finds every field and chosen picture. */}
      {step !== "done" && (
            <div ref={form} hidden={step !== "basics"} onInput={remember} onChange={remember} onClick={remember} onKeyUp={remember} onPointerUp={remember}>
            {previous && !last && !basics && !restored && (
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
              copyPictures={restored?.pictures ?? last ?? undefined}
              defaults={restored?.defaults ?? { year: defaultYear, name: moved(last?.name ?? ""), nameTa: last?.nameTa ? moved(last.nameTa) : null, startDate: "", endDate: "", venue: last?.venue ?? null, logoUrl: null, avatarUrl: null, memorialText: last?.memorialText ?? null, memorialTextTa: last?.memorialTextTa ?? null }}
              submitLabel={t("continue")}
              rejected={rejected}
              onDraft={(form) => {
                if (editions.some((e) => e.year === Number(form.get("year")))) return { year: "yearTaken" };
                setRejected({});
                setBasics(form);
                fields.current = [...form];
                setStep("clone");
                return null;
              }}
              onSaved={() => {}}
              secondary={<Button type="button" variant="ghost" size="lg" onClick={() => void forget().then(() => router.push("/setup/edition"))}>{t("cancel")}</Button>}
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
