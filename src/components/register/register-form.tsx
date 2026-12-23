"use client";

import { DateField } from "@/components/ui/date-field";
import { todayIso } from "@/domain/import/dates";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Check, CheckCircle2, Info, Printer, RotateCcw, Save, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { localized } from "@/lib/i18n/localized";
import {
  checkDuplicatesAction, createRegistration, getPersonMatchAction, searchSchoolsAction,
  type DuplicateCheck,
} from "@/lib/api/registration";
import type { PersonMatch } from "@/lib/api/registration-types";
import { DuplicateCallout } from "./duplicate-callout";
import { GRADE_OPTIONS, suggestNextGrade } from "@/domain";
import { PersonFinder } from "./person-finder";
import { registrationInputSchema } from "./schema";

export type CategoryOption = {
  id: string;
  code: string;
  name: string;
  nameTa: string | null;
  competitions: { id: string; code: string; name: string; nameTa: string | null }[];
};

type Form = {
  firstName: string; lastName: string; firstNameTa: string; lastNameTa: string;
  dateOfBirth: string; phone: string; guardianName: string; guardianPhone: string; address: string;
  school: string; grade: string; categoryId: string; competitionIds: string[];
  certificateLocale: "en" | "ta"; notes: string;
};

const blank = (locale: string): Form => ({
  firstName: "", lastName: "", firstNameTa: "", lastNameTa: "", dateOfBirth: "", phone: "",
  guardianName: "", guardianPhone: "", address: "", school: "", grade: "", categoryId: "",
  competitionIds: [], certificateLocale: locale === "ta" ? "ta" : "en", notes: "",
});

function fromPerson(p: PersonMatch, locale: string): Form {
  return {
    ...blank(locale),
    firstName: p.firstName, lastName: p.lastName, firstNameTa: p.firstNameTa ?? "", lastNameTa: p.lastNameTa ?? "",
    dateOfBirth: p.dateOfBirth, phone: p.phone ?? "", guardianName: p.guardianName ?? "",
    guardianPhone: p.guardianPhone ?? "", address: p.address ?? "",
    school: p.last?.school ?? "", grade: suggestNextGrade(p.last?.grade) ?? "",
  };
}


function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[16px] border border-border bg-card p-4 shadow-sm sm:p-6" aria-labelledby={`sec-${n}`}>
      <h2 id={`sec-${n}`} className="mb-4 flex items-center gap-2.5 text-lg font-semibold">
        <span className="nums flex size-7 items-center justify-center rounded-full bg-primary-soft text-sm text-primary">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export function RegisterForm({ categories, initialPerson }: { categories: CategoryOption[]; initialPerson: PersonMatch | null }) {
  const t = useTranslations("register");
  const locale = useLocale();
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => (initialPerson ? fromPerson(initialPerson, locale) : blank(locale)));
  const [person, setPerson] = useState<PersonMatch | null>(initialPerson);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dups, setDups] = useState<DuplicateCheck>({ exact: [], likely: [] });
  const [schools, setSchools] = useState<string[]>([]);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const finderRef = useRef<HTMLInputElement>(null);
  const firstNameRef = useRef<HTMLInputElement>(null);
  const [anotherMode, setAnotherMode] = useState(false);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => (e[k] || e[`person.${k}`] ? { ...e, [k]: "", [`person.${k}`]: "" } : e));
  };

  const category = categories.find((c) => c.id === form.categoryId);
  const suggested = suggestNextGrade(person?.last?.grade);
  const catName = (c: { name: string; nameTa: string | null }) => localized(locale, c.name, c.nameTa);

  const canCheckDups = !person && !!form.firstName.trim() && !!form.lastName.trim() && /^\d{4}-\d{2}-\d{2}$/.test(form.dateOfBirth);

  // Soft duplicate check for a brand-new person (never blocks saving).
  useEffect(() => {
    if (!canCheckDups) return;
    let live = true;
    const timer = setTimeout(() => {
      checkDuplicatesAction({ firstName: form.firstName, lastName: form.lastName, dateOfBirth: form.dateOfBirth, phone: form.phone })
        .then((r) => live && setDups(r))
        .catch(() => live && setDups({ exact: [], likely: [] }));
    }, 400);
    return () => { live = false; clearTimeout(timer); };
  }, [canCheckDups, form.firstName, form.lastName, form.dateOfBirth, form.phone]);

  // School autocomplete from previous entries.
  useEffect(() => {
    const term = form.school.trim();
    if (term.length < 1) return;
    let live = true;
    const timer = setTimeout(() => {
      searchSchoolsAction(term).then((r) => live && setSchools(r)).catch(() => live && setSchools([]));
    }, 200);
    return () => { live = false; clearTimeout(timer); };
  }, [form.school]);

  const selectPerson = useCallback((p: PersonMatch) => {
    setPerson(p);
    setForm(fromPerson(p, locale));
    setErrors({});
    setServerError(null);
  }, [locale]);

  function newPerson(typed: string) {
    setPerson(null);
    const next = blank(locale);
    // A typed name goes into the name fields; digits go to phone.
    if (/^[\d\s+()-]+$/.test(typed)) next.phone = typed;
    else if (typed && !/^p[-\s]?\d+$/i.test(typed)) {
      const [first, ...rest] = typed.split(/\s+/);
      next.firstName = first;
      next.lastName = rest.join(" ");
    }
    setForm(next);
    setErrors({});
    setServerError(null);
    setTimeout(() => firstNameRef.current?.focus(), 0);
  }

  async function useExisting(p: { id: string }) {
    const full = await getPersonMatchAction(p.id);
    if (full) selectPerson(full);
  }

  function reset() {
    setPerson(null);
    setForm(blank(locale));
    setErrors({});
    setServerError(null);
    setDups({ exact: [], likely: [] });
    setTimeout(() => finderRef.current?.focus(), 0);
  }

  function submit(another: boolean) {
    if (pending || person?.registered) return;
    setAnotherMode(another);
    setServerError(null);
    const payload = {
      personId: person?.id,
      person: {
        firstName: form.firstName, lastName: form.lastName, firstNameTa: form.firstNameTa, lastNameTa: form.lastNameTa,
        dateOfBirth: form.dateOfBirth, phone: form.phone, guardianName: form.guardianName,
        guardianPhone: form.guardianPhone, address: form.address,
      },
      school: form.school, grade: form.grade, ageCategoryId: form.categoryId,
      competitionIds: form.competitionIds, certificateLocale: form.certificateLocale, notes: form.notes,
    };
    const parsed = registrationInputSchema.safeParse(payload);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const path = issue.path.join(".");
        const key = path.startsWith("person.") ? path.slice(7) : path === "ageCategoryId" ? "categoryId" : path;
        next[key] = key === "dateOfBirth" ? t("errors.dob") : key === "competitionIds" ? t("errors.pickCompetition") : key === "categoryId" ? t("errors.pickCategory") : t("errors.required");
      }
      setErrors(next);
      const firstKey = Object.keys(next)[0];
      document.getElementById(`f-${firstKey}`)?.focus();
      return;
    }
    start(async () => {
      let res;
      try {
        res = await createRegistration(payload);
      } catch {
        setServerError(t("errors.failed"));
        return;
      }
      if (!res.ok) {
        setServerError(t(`errors.server.${res.error}`));
        if (res.error === "alreadyRegistered" && res.entryId) setPerson((p) => (p ? { ...p, registered: { entryId: res.entryId!, indexNumber: "" } } : p));
        return;
      }
      toast.custom(
        (id) => (
          <div className="flex w-[min(92vw,360px)] items-center gap-4 rounded-[16px] border border-border bg-card p-4 shadow-lg">
            <CheckCircle2 className="size-6 shrink-0 text-success" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-muted">{t("toast.saved", { name: res.personName })}</p>
              <p className="nums text-3xl font-semibold tracking-tight">{res.indexNumber}</p>
              <Link href={`/registration/slip?id=${res.entryId}`} onClick={() => toast.dismiss(id)} className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary">
                <Printer className="size-4" aria-hidden /> {t("toast.printSlip")}
              </Link>
            </div>
          </div>
        ),
        { duration: 12_000 },
      );
      if (another) reset();
      else router.push("/registration/entries");
    });
  }

  function toggleCompetition(id: string) {
    set("competitionIds", form.competitionIds.includes(id) ? form.competitionIds.filter((x) => x !== id) : [...form.competitionIds, id]);
  }

  const gradeLabel = (g: string) => {
    if (g === "LKG") return t("grade.lkg");
    if (g === "UKG") return t("grade.ukg");
    return t("grade.n", { n: g.replace(/\D/g, "") });
  };

  return (
    <form
      noValidate
      onSubmit={(e) => { e.preventDefault(); submit(false); }}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); submit(true); }
      }}
      className="space-y-5"
    >
      <Section n={1} title={t("sections.find")}>
        <PersonFinder inputRef={finderRef} onSelect={selectPerson} onNew={newPerson} />
        <p className="mt-2 text-xs text-muted">{t("find.hint")}</p>
        {person && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[12px] bg-primary-soft px-4 py-3">
            <p className="text-sm">
              <span className="font-medium">{person.firstName} {person.lastName}</span>{" "}
              <span className="nums text-muted">{person.personCode}</span>
              {person.last && <span className="block text-muted">{t("find.lastYear", { year: person.last.year, school: person.last.school, grade: person.last.grade })}</span>}
            </p>
            <Button type="button" size="sm" variant="ghost" className="min-h-11 sm:min-h-8" onClick={reset}><RotateCcw /> {t("find.clear")}</Button>
          </div>
        )}
        {person?.registered && (
          <div role="alert" className="mt-4 rounded-[12px] border border-info/40 bg-info-soft p-4 text-sm">
            <p className="flex items-center gap-2 font-medium text-info"><Info className="size-4" aria-hidden /> {t("find.alreadyTitle")}</p>
            <p className="mt-1 text-muted">{t("find.alreadyBody", { index: person.registered.indexNumber })}</p>
            <Link href={`/registration/slip?id=${person.registered.entryId}`} className="mt-2 inline-flex min-h-11 items-center gap-1.5 font-medium text-primary">
              <Printer className="size-4" aria-hidden /> {t("toast.printSlip")}
            </Link>
          </div>
        )}
      </Section>

      <Section n={2} title={person ? t("sections.details") : t("sections.newDetails")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("fields.firstName")} htmlFor="f-firstName" required error={errors.firstName}>
            <Input ref={firstNameRef} id="f-firstName" className="text-base" autoComplete="off" aria-describedby="f-firstName-error" aria-invalid={!!errors.firstName} value={form.firstName} onChange={(e) => set("firstName", e.target.value)} />
          </Field>
          <Field label={t("fields.lastName")} htmlFor="f-lastName" required error={errors.lastName}>
            <Input id="f-lastName" className="text-base" autoComplete="off" aria-describedby="f-lastName-error" aria-invalid={!!errors.lastName} value={form.lastName} onChange={(e) => set("lastName", e.target.value)} />
          </Field>
          <Field label={t("fields.firstNameTa")} htmlFor="f-firstNameTa" hint={t("fields.optional")}>
            <Input id="f-firstNameTa" lang="ta" className="text-base" value={form.firstNameTa} onChange={(e) => set("firstNameTa", e.target.value)} />
          </Field>
          <Field label={t("fields.lastNameTa")} htmlFor="f-lastNameTa" hint={t("fields.optional")}>
            <Input id="f-lastNameTa" lang="ta" className="text-base" value={form.lastNameTa} onChange={(e) => set("lastNameTa", e.target.value)} />
          </Field>
          <Field label={t("fields.dob")} htmlFor="f-dateOfBirth" required error={errors.dateOfBirth}>
            <DateField id="f-dateOfBirth" max={todayIso()} aria-describedby="f-dateOfBirth-error" aria-invalid={!!errors.dateOfBirth} value={form.dateOfBirth} onValueChange={(v) => set("dateOfBirth", v)} />
          </Field>
          <Field label={t("fields.phone")} htmlFor="f-phone" hint={t("fields.optional")}>
            <Input id="f-phone" type="tel" inputMode="tel" className="nums text-base" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          <Field label={t("fields.guardian")} htmlFor="f-guardianName" hint={t("fields.optional")}>
            <Input id="f-guardianName" className="text-base" value={form.guardianName} onChange={(e) => set("guardianName", e.target.value)} />
          </Field>
          <Field label={t("fields.guardianPhone")} htmlFor="f-guardianPhone" hint={t("fields.optional")}>
            <Input id="f-guardianPhone" type="tel" inputMode="tel" className="nums text-base" value={form.guardianPhone} onChange={(e) => set("guardianPhone", e.target.value)} />
          </Field>
          <div className="sm:col-span-2">
            <Field label={t("fields.address")} htmlFor="f-address" hint={t("fields.optional")}>
              <Textarea id="f-address" className="min-h-16 text-base" value={form.address} onChange={(e) => set("address", e.target.value)} />
            </Field>
          </div>
        </div>
        {!person && (
          <div className="mt-4">
            <DuplicateCallout exact={canCheckDups ? dups.exact : []} likely={canCheckDups ? dups.likely : []} onUse={useExisting} />
          </div>
        )}
      </Section>

      <Section n={3} title={t("sections.thisYear")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("fields.school")} htmlFor="f-school" required error={errors.school}>
            <Input id="f-school" list="school-options" autoComplete="off" className="text-base" aria-describedby="f-school-error" aria-invalid={!!errors.school} value={form.school} onChange={(e) => set("school", e.target.value)} />
            <datalist id="school-options">{(form.school.trim() ? schools : []).map((s) => <option key={s} value={s} />)}</datalist>
          </Field>
          <Field label={t("fields.grade")} htmlFor="f-grade" required error={errors.grade} hint={suggested && form.grade !== suggested ? t("fields.gradeSuggested", { grade: suggested }) : undefined}>
            <Input id="f-grade" className="text-base" autoComplete="off" aria-describedby="f-grade-error" aria-invalid={!!errors.grade} value={form.grade} onChange={(e) => set("grade", e.target.value)} />
          </Field>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t("fields.grade")}>
          {GRADE_OPTIONS.map((g) => {
            const on = form.grade.trim().toLowerCase() === g.toLowerCase();
            return (
              <button
                key={g} type="button" aria-pressed={on} onClick={() => set("grade", g)}
                className={cn(
                  "press nums min-h-11 min-w-11 rounded-full border px-3.5 text-sm",
                  on ? "border-primary bg-primary text-primary-fg" : "border-border bg-card [@media(hover:hover)]:hover:bg-primary-soft",
                  !on && g === suggested && "border-primary text-primary",
                )}
              >
                {gradeLabel(g)}
                {!on && g === suggested && <span className="sr-only"> ({t("fields.suggested")})</span>}
              </button>
            );
          })}
        </div>

        <div className="mt-6">
          <p id="cat-label" className="mb-1.5 text-sm font-medium">{t("fields.category")}</p>
          <div id="f-categoryId" role="radiogroup" aria-labelledby="cat-label" aria-describedby="f-categoryId-error" className="flex flex-wrap gap-1.5 rounded-[12px] bg-primary-soft p-1.5">
            {categories.map((c) => {
              const on = c.id === form.categoryId;
              return (
                <button
                  key={c.id} type="button" role="radio" aria-checked={on}
                  onClick={() => { if (!on) { set("categoryId", c.id); set("competitionIds", []); } }}
                  className={cn(
                    "press min-h-11 flex-1 rounded-[8px] px-4 text-sm font-medium",
                    on ? "bg-card text-primary shadow-sm" : "text-muted [@media(hover:hover)]:hover:text-foreground",
                  )}
                >
                  <span className="nums mr-1.5 text-xs">{c.code}</span>{catName(c)}
                </button>
              );
            })}
          </div>
          {errors.categoryId && <p id="f-categoryId-error" role="alert" className="mt-1 text-xs text-danger">{errors.categoryId}</p>}
        </div>

        <div className="mt-6" id="f-competitionIds" tabIndex={-1}>
          <p className="mb-1.5 text-sm font-medium">{t("fields.competitions")}</p>
          {!category ? (
            <p className="rounded-[12px] border border-dashed border-border p-4 text-sm text-muted">{t("fields.pickCategoryFirst")}</p>
          ) : category.competitions.length === 0 ? (
            <p className="rounded-[12px] border border-dashed border-border p-4 text-sm text-muted">{t("fields.noCompetitions")}</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {category.competitions.map((c) => {
                const on = form.competitionIds.includes(c.id);
                return (
                  <button
                    key={c.id} type="button" role="checkbox" aria-checked={on} onClick={() => toggleCompetition(c.id)}
                    className={cn(
                      "press flex min-h-14 items-center gap-3 rounded-[12px] border px-4 py-2 text-left",
                      on ? "border-primary bg-primary-soft" : "border-border bg-card [@media(hover:hover)]:hover:border-primary/50",
                    )}
                  >
                    <span aria-hidden className={cn("flex size-5 shrink-0 items-center justify-center rounded-md border", on ? "border-primary bg-primary text-primary-fg" : "border-border")}>
                      {on && <Check className="size-3.5" />}
                    </span>
                    <span className="min-w-0 text-sm font-medium">{catName(c)}</span>
                  </button>
                );
              })}
            </div>
          )}
          {errors.competitionIds && <p role="alert" className="mt-1 text-xs text-danger">{errors.competitionIds}</p>}
        </div>

        <div className="mt-6">
          <p id="cert-label" className="mb-1.5 text-sm font-medium">{t("fields.certLanguage")}</p>
          <div role="radiogroup" aria-labelledby="cert-label" className="inline-flex gap-1 rounded-[12px] bg-primary-soft p-1">
            {(["en", "ta"] as const).map((l) => (
              <button
                key={l} type="button" role="radio" aria-checked={form.certificateLocale === l} onClick={() => set("certificateLocale", l)}
                lang={l}
                className={cn("press min-h-11 min-w-24 rounded-[8px] px-4 text-sm font-medium", form.certificateLocale === l ? "bg-card text-primary shadow-sm" : "text-muted")}
              >
                {t(`locales.${l}`)}
              </button>
            ))}
          </div>
        </div>
      </Section>

      <div className="sticky bottom-0 z-10 -mx-4 border-t border-border bg-card/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        {serverError && <p role="alert" className="mb-2 text-sm text-danger">{serverError}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <p className="mr-auto hidden text-xs text-muted md:block">{t("footer.shortcut")}</p>
          <Button type="button" variant="secondary" size="lg" disabled={!!person?.registered} loading={pending && anotherMode} onClick={() => submit(true)} className="min-h-12 flex-1 sm:flex-none">
            <UserPlus /> {t("footer.saveAnother")}
          </Button>
          <Button type="submit" size="lg" disabled={!!person?.registered} loading={pending && !anotherMode} className="min-h-12 flex-1 sm:flex-none">
            <Save /> {t("footer.save")}
          </Button>
        </div>
      </div>
    </form>
  );
}
