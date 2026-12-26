"use client";

import { DateField } from "@/components/ui/date-field";
import { todayIso } from "@/domain/import/dates";
import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Check, CheckCircle2, Info, Phone, Printer, RotateCcw, Trophy, UserPlus, UserRound, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { InfoHint } from "@/components/ui/info-hint";
import { cn } from "@/lib/utils";
import { localized } from "@/lib/i18n/localized";
import {
  checkDuplicatesAction, createRegistration, getPersonMatchAction, searchSchoolsAction,
  type DuplicateCheck,
} from "@/lib/api/registration";
import type { PersonMatch } from "@/lib/api/registration-types";
import { DuplicateCallout } from "./duplicate-callout";
import { categoryForGrade, GRADE_OPTIONS, suggestNextGrade } from "@/domain";
import { Combobox } from "@/components/ui/combobox";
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
  dateOfBirth: string; phone: string; email: string; guardianName: string; guardianPhone: string; address: string;
  school: string; grade: string; categoryId: string; competitionIds: string[];
  certificateLocale: "en" | "ta"; notes: string;
};

const blank = (): Form => ({
  firstName: "", lastName: "", firstNameTa: "", lastNameTa: "", dateOfBirth: "", phone: "",
  email: "", guardianName: "", guardianPhone: "", address: "", school: "", grade: "", categoryId: "",
  competitionIds: [], // certificates are printed in Tamil
  certificateLocale: "ta", notes: "",
});

function fromPerson(p: PersonMatch): Form {
  return {
    ...blank(),
    firstName: p.firstName, lastName: p.lastName, firstNameTa: p.firstNameTa ?? "", lastNameTa: p.lastNameTa ?? "",
    dateOfBirth: p.dateOfBirth, phone: p.phone || p.guardianPhone || "", guardianName: p.guardianName ?? "",
    guardianPhone: p.guardianPhone ?? "", email: p.email ?? "", address: p.address ?? "",
    school: p.last?.school ?? "", grade: suggestNextGrade(p.last?.grade) ?? "",
  };
}


function Section({ icon: Icon, done, title, hint, note, aside, className, children }: { aside?: React.ReactNode; icon: LucideIcon; done?: boolean; title: string; hint?: string; note?: string; className?: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section className={cn("min-w-0 space-y-3 rounded-[20px] border border-border/60 bg-card p-3.5 shadow-[var(--shadow-md)]", className)} aria-labelledby={id}>
      <div className="flex flex-wrap items-center gap-2.5 border-b border-border/70 pb-3">
        {/* turns into a tick once everything required here is filled in */}
        <span className={cn("flex size-8 items-center justify-center rounded-[10px] bg-gradient-to-br from-white/25 to-black/10 text-primary-fg shadow-[0_6px_14px_-6px_rgb(180_71_15/0.6)] transition-colors", done ? "bg-success" : "bg-primary")} aria-hidden>
          {done ? <Check className="size-4" /> : <Icon className="size-4" />}
        </span>
        <h2 id={id} className="text-base font-semibold">{title}</h2>
        {note && <span className="text-xs text-muted">{note}</span>}
        {hint && <InfoHint>{hint}</InfoHint>}
        {aside && <div className="min-w-52 flex-1">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

const REQUIRED = 7;
const PERSON_KEYS = ["firstName", "lastName", "dateOfBirth"];

export function RegisterForm({ header, categories, initialPerson }: { header?: React.ReactNode; categories: CategoryOption[]; initialPerson: PersonMatch | null }) {
  const t = useTranslations("register");
  const locale = useLocale();
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => (initialPerson ? fromPerson(initialPerson) : blank()));
  const [person, setPerson] = useState<PersonMatch | null>(initialPerson);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dups, setDups] = useState<DuplicateCheck>({ exact: [], likely: [] });
  const [schools, setSchools] = useState<string[]>([]);
  const [schoolsSeen, setSchoolsSeen] = useState(0);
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

  // Every school used so far; a new one typed here joins the list once saved.
  useEffect(() => {
    let live = true;
    searchSchoolsAction("").then((r) => live && setSchools(r)).catch(() => live && setSchools([]));
    return () => { live = false; };
  }, [schoolsSeen]);

  /** Choosing a grade also picks the age category it belongs to. */
  const chooseGrade = (grade: string) => {
    set("grade", grade);
    const match = categoryForGrade(grade, categories);
    if (match && match.id !== form.categoryId) {
      set("categoryId", match.id);
      set("competitionIds", []);
    }
  };

  const selectPerson = useCallback((p: PersonMatch) => {
    setPerson(p);
    setForm(fromPerson(p));
    setErrors({});
    setServerError(null);
  }, []);

  function newPerson(typed: string) {
    setPerson(null);
    const next = blank();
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
    setForm(blank());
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
        guardianPhone: form.guardianPhone, email: form.email.trim(), address: form.address,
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
        next[key] = key === "email" ? t("errors.email") : key === "dateOfBirth" ? t("errors.dob") : key === "competitionIds" ? t("errors.pickCompetition") : key === "categoryId" ? t("errors.pickCategory") : t("errors.required");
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
      setSchoolsSeen((n) => n + 1);
      if (another) reset();
      else router.push("/registration/entries");
    });
  }

  function toggleCompetition(id: string) {
    set("competitionIds", form.competitionIds.includes(id) ? form.competitionIds.filter((x) => x !== id) : [...form.competitionIds, id]);
  }

  const gradeLabel = (g: string) => {
    if (g === "Pre-KG") return t("grade.pkg");
    if (g === "LKG") return t("grade.lkg");
    if (g === "UKG") return t("grade.ukg");
    return t("grade.n", { n: g.replace(/\D/g, "") });
  };

  const missing = (
    [
      ["firstName", !form.firstName.trim(), t("fields.firstName")],
      ["lastName", !form.lastName.trim(), t("fields.lastName")],
      ["dateOfBirth", !form.dateOfBirth, t("fields.dob")],
      ["school", !form.school.trim(), t("fields.school")],
      ["grade", !form.grade.trim(), t("fields.grade")],
      ["categoryId", !form.categoryId, t("fields.category")],
      ["competitionIds", !form.competitionIds.length, t("fields.competitions")],
    ] as const
  ).flatMap(([key, empty, label]) => (empty ? [{ key: key as string, label }] : []));

  return (
    <form
      noValidate
      onSubmit={(e) => { e.preventDefault(); submit(false); }}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); submit(true); }
      }}
      data-fill
      className="flex min-h-0 flex-1 flex-col gap-2"
    >
      <div className="mac-scroll -mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-1 [&>header]:mb-5">
      {header}
      <div className="grid gap-x-3 gap-y-2.5 xl:grid-cols-2">
      <Section icon={UserRound} done={!missing.some((m) => PERSON_KEYS.includes(m.key))} title={person ? t("sections.details") : t("sections.newDetails")} hint={t("find.hint")} aside={<PersonFinder inputRef={finderRef} onSelect={selectPerson} onNew={newPerson} />}>
        {person && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] bg-primary-soft px-3 py-1">
            <p className="text-sm">
              <span className="font-medium">{person.firstName} {person.lastName}</span>{" "}
              <span className="nums text-muted">{person.personCode}</span>
              {person.last && <span className="block text-muted">{t("find.lastYear", { year: person.last.year, school: person.last.school, grade: person.last.grade })}</span>}
            </p>
            <Button type="button" size="sm" variant="ghost" className="min-h-11 sm:min-h-8" onClick={reset}><RotateCcw /> {t("find.clear")}</Button>
          </div>
        )}
        {person?.registered && (
          <div role="alert" className="flex flex-wrap items-center gap-x-2 rounded-[12px] border border-info/40 bg-info-soft px-3 text-sm">
            <Info className="size-4 text-info" aria-hidden />
            <p className="font-medium text-info">{t("find.alreadyTitle")}</p>
            <InfoHint>{t("find.alreadyBody", { index: person.registered.indexNumber })}</InfoHint>
            <span className="nums min-w-0 truncate font-semibold">{person.registered.indexNumber}</span>
            <Link href={`/registration/slip?id=${person.registered.entryId}`} className="ml-auto inline-flex min-h-11 items-center gap-1.5 font-medium text-primary">
              <Printer className="size-4" aria-hidden /> {t("toast.printSlip")}
            </Link>
          </div>
        )}
        <div className="grid gap-x-3 gap-y-1 sm:grid-cols-3">
          <Field label={t("fields.firstName")} htmlFor="f-firstName" required error={errors.firstName}>
            <Input ref={firstNameRef} id="f-firstName" className="text-base" autoComplete="off" aria-describedby="f-firstName-error" aria-invalid={!!errors.firstName} value={form.firstName} onChange={(e) => set("firstName", e.target.value)} />
          </Field>
          <Field label={t("fields.lastName")} htmlFor="f-lastName" required error={errors.lastName}>
            <Input id="f-lastName" className="text-base" autoComplete="off" aria-describedby="f-lastName-error" aria-invalid={!!errors.lastName} value={form.lastName} onChange={(e) => set("lastName", e.target.value)} />
          </Field>
          <Field label={t("fields.dob")} htmlFor="f-dateOfBirth" required error={errors.dateOfBirth}>
            <DateField id="f-dateOfBirth" max={todayIso()} aria-describedby="f-dateOfBirth-error" aria-invalid={!!errors.dateOfBirth} value={form.dateOfBirth} onValueChange={(v) => set("dateOfBirth", v)} />
          </Field>
          <Field label={t("fields.firstNameTa")} htmlFor="f-firstNameTa">
            <Input id="f-firstNameTa" lang="ta" className="text-base" value={form.firstNameTa} onChange={(e) => set("firstNameTa", e.target.value)} />
          </Field>
          <Field label={t("fields.lastNameTa")} htmlFor="f-lastNameTa">
            <Input id="f-lastNameTa" lang="ta" className="text-base" value={form.lastNameTa} onChange={(e) => set("lastNameTa", e.target.value)} />
          </Field>
        </div>
        {!person && (
          <div>
            <DuplicateCallout exact={canCheckDups ? dups.exact : []} likely={canCheckDups ? dups.likely : []} onUse={useExisting} />
          </div>
        )}
      </Section>

      <Section icon={Trophy} done={!missing.some((m) => !PERSON_KEYS.includes(m.key))} title={t("sections.thisYear")}>
        <div className="grid gap-x-3 gap-y-2 grid-cols-2 sm:grid-cols-[minmax(0,1fr)_7.5rem_11rem]">
          <div className="col-span-2 sm:col-span-1">
          <Field label={t("fields.school")} htmlFor="f-school" required error={errors.school}>
            <Combobox id="f-school" slide value={form.school} onChange={(v) => set("school", v)} options={schools.map((x) => ({ value: x, label: x }))}
              placeholder={t("fields.schoolPick")} search={t("fields.schoolSearch")} addLabel={(name) => t("fields.addSchool", { name })}
              adder={{ open: t("fields.newSchool"), name: t("fields.newSchoolName"), add: t("fields.add") }}
              aria-describedby="f-school-error" aria-invalid={!!errors.school} />
          </Field>
          </div>
          <Field label={t("fields.grade")} htmlFor="f-grade" required error={errors.grade} hint={suggested && form.grade !== suggested ? t("fields.gradeSuggested", { grade: suggested }) : undefined}>
            <Combobox id="f-grade" columns={3} value={form.grade} onChange={chooseGrade} options={GRADE_OPTIONS.map((g) => ({ value: g, label: gradeLabel(g) }))}
              placeholder={t("fields.gradePick")} aria-describedby="f-grade-error" aria-invalid={!!errors.grade} />
          </Field>
          <Field label={t("fields.category")} htmlFor="f-categoryId" error={errors.categoryId}>
            <Combobox id="f-categoryId" columns={3} value={form.categoryId} options={categories.map((c) => {
              // "Senior (Grades 10 to 13)" reads better on two lines
              const [, label, detail] = /^(.*?)\s*\((.*)\)$/.exec(catName(c)) ?? [null, catName(c), undefined];
              return { value: c.id, label: label ?? catName(c), detail };
            })}
              onChange={(id) => { if (id !== form.categoryId) { set("categoryId", id); set("competitionIds", []); } }}
              placeholder={t("fields.gradePick")} aria-describedby="f-categoryId-error" aria-invalid={!!errors.categoryId} />
          </Field>
        </div>
        <div id="f-competitionIds" tabIndex={-1}>
          <div className="mb-1.5 flex items-center gap-2">
            <p className="text-sm font-medium">{t("fields.competitions")}</p>
            {errors.competitionIds && <p role="alert" className="ml-auto text-xs text-danger">{errors.competitionIds}</p>}
          </div>
          {!category ? (
            <p className="flex min-h-11 items-center rounded-[10px] border border-dashed border-border px-3 text-sm text-muted">{t("fields.pickCategoryFirst")}</p>
          ) : category.competitions.length === 0 ? (
            <p className="rounded-[12px] border border-dashed border-border p-4 text-sm text-muted">{t("fields.noCompetitions")}</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {category.competitions.map((c) => {
                const on = form.competitionIds.includes(c.id);
                return (
                  <button
                    key={c.id} type="button" role="checkbox" aria-checked={on} onClick={() => toggleCompetition(c.id)}
                    className={cn(
                      "press flex min-h-11 items-center gap-2 rounded-[10px] border px-3 py-1.5 text-left",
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
        </div>

      </Section>

      <Section icon={Phone} title={t("sections.contact")} note={t("fields.optional")} className="xl:col-span-2">
        <div className="grid gap-x-3 gap-y-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1.4fr]">
          <Field label={t("fields.phone")} htmlFor="f-phone">
            <Input id="f-phone" type="tel" inputMode="tel" className="nums text-base" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          <Field label={t("fields.guardian")} htmlFor="f-guardianName">
            <Input id="f-guardianName" className="text-base" value={form.guardianName} onChange={(e) => set("guardianName", e.target.value)} />
          </Field>
          <Field label={t("fields.email")} htmlFor="f-email" error={errors.email}>
            <Input id="f-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" className="text-base" aria-describedby="f-email-error" aria-invalid={!!errors.email} value={form.email} onChange={(e) => set("email", e.target.value)} />
          </Field>
          <div>
            <Field label={t("fields.address")} htmlFor="f-address">
              <Input id="f-address" className="text-base" value={form.address} onChange={(e) => set("address", e.target.value)} />
            </Field>
          </div>
        </div>
      </Section>

      </div>
      </div>

      <div className="mb-1 shrink-0">
        {serverError && <p role="alert" className="mb-2 text-sm text-danger">{serverError}</p>}
        <div className={cn("overflow-hidden rounded-[20px] border bg-card shadow-[var(--shadow-lg)] transition-colors", missing.length ? "border-border" : "border-success")}>
          {/* how far through the required fields */}
          <div className="h-1 bg-primary-soft" aria-hidden>
            <div className={cn("h-full transition-[width] duration-300", missing.length ? "bg-primary" : "bg-success")} style={{ width: `${((REQUIRED - missing.length) / REQUIRED) * 100}%` }} />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2.5 p-2">
            <div className="mr-auto hidden min-w-0 flex-1 items-center gap-1.5 overflow-hidden pl-1 text-sm md:flex">
              {person?.registered ? null : missing.length ? (
                <>
                  <span className="mr-1 shrink-0 font-medium text-muted">{t("footer.missing")}</span>
                  {missing.slice(0, 3).map((m) => (
                    <button key={m.key} type="button" onClick={() => document.getElementById(`f-${m.key}`)?.focus()}
                      className="press min-h-9 shrink-0 whitespace-nowrap rounded-full border border-border bg-card px-3 text-xs font-semibold pointer-coarse:min-h-11 [@media(hover:hover)]:hover:border-primary [@media(hover:hover)]:hover:bg-primary-soft">
                      {m.label}
                    </button>
                  ))}
                  {missing.length > 3 && (
                    <button type="button" onClick={() => document.getElementById(`f-${missing[3].key}`)?.focus()}
                      className="press nums min-h-9 shrink-0 rounded-full px-2 text-xs font-semibold text-muted pointer-coarse:min-h-11">+{missing.length - 3}</button>
                  )}
                </>
              ) : (
                <span className="flex items-center gap-2 font-semibold text-success">
                  <CheckCircle2 className="size-5" aria-hidden /> {t("footer.ready")}
                  <span className="truncate font-medium text-foreground">{`${form.firstName} ${form.lastName}`.trim()}</span>
                </span>
              )}
            </div>
            <Button type="button" variant="secondary" size="lg" title={t("footer.shortcut")} disabled={!!person?.registered} loading={pending && anotherMode} onClick={() => submit(true)}
              className="min-h-11 flex-1 rounded-full border border-primary/30 bg-primary-soft px-5 font-semibold text-primary shadow-sm sm:flex-none [@media(hover:hover)]:hover:border-primary [@media(hover:hover)]:hover:bg-primary-soft">
              <UserPlus /> {t("footer.saveAnother")}
            </Button>
            <Button type="submit" size="lg" disabled={!!person?.registered} loading={pending && !anotherMode}
              className="min-h-11 flex-1 rounded-full bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] px-7 font-semibold text-white shadow-[0_10px_22px_-8px_rgb(180_71_15/0.7)] sm:min-w-44 sm:flex-none [@media(hover:hover)]:hover:brightness-110">
              <Check /> {t("footer.save")}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
