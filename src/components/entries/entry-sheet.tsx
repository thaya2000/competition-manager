"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Ban, Hash, Printer, RotateCcw, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Sheet } from "@/components/ui/sheet";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Pill } from "@/components/status-badge";
import { Skeleton } from "@/components/states";
import { diffCompetitions, lockedChanges } from "@/domain/entryRules";
import { localized } from "@/lib/i18n/localized";
import { loadEntryDetail, reissueIndexNumber, updateEntry } from "@/lib/api/registration";
import type { EntryDetail } from "@/lib/api/registration-types";
import { StatusDialog } from "./status-dialog";

/** Side sheet for one entry: read details, edit, withdraw/restore, reissue index (organizer+). */
export function EntrySheet({ entryId, onClose, canOrganize, onChanged }: { entryId: string | null; onClose: () => void; canOrganize: boolean; onChanged: () => void }) {
  const t = useTranslations("entries");
  const [reload, setReload] = useState(0);
  const [title, setTitle] = useState<{ name: string; index: string } | null>(null);

  return (
    <Sheet
      open={!!entryId}
      onOpenChange={(o) => !o && onClose()}
      side="right"
      responsive
      title={title?.name ?? t("title")}
      description={title ? <span className="nums">{title.index}</span> : undefined}
      className="sm:max-w-lg"
    >
      {entryId && (
        <EntryLoader
          key={`${entryId}:${reload}`}
          entryId={entryId}
          canOrganize={canOrganize}
          onLoaded={(d) => setTitle({ name: `${d.person.firstName} ${d.person.lastName}`, index: d.indexNumber })}
          onSaved={() => { onChanged(); setReload((n) => n + 1); }}
        />
      )}
    </Sheet>
  );
}

/** Fetches on mount (remounted via key on reload), so no state is set synchronously in the effect. */
function EntryLoader({ entryId, canOrganize, onLoaded, onSaved }: { entryId: string; canOrganize: boolean; onLoaded: (d: EntryDetail) => void; onSaved: () => void }) {
  const t = useTranslations("entries");
  const tc = useTranslations("common");
  const ts = useTranslations("common.status");
  const locale = useLocale();
  const [detail, setDetail] = useState<EntryDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    loadEntryDetail(entryId)
      .then((d) => { if (!live) return; if (d) { setDetail(d); onLoaded(d); } else setFailed(true); })
      .catch(() => live && setFailed(true));
    return () => { live = false; };
    // onLoaded is stable enough: it only sets the sheet title.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryId, attempt]);

  if (failed) {
    return (
      <div role="alert" className="space-y-3 py-6 text-center">
        <p className="text-sm text-danger">{t("sheet.loadError")}</p>
        <Button variant="secondary" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>{tc("tryAgain")}</Button>
      </div>
    );
  }
  if (!detail) {
    return (
      <div className="space-y-4 py-2" role="status" aria-label={tc("loading")}>
        {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-11" />)}
      </div>
    );
  }
  return <EntryForm detail={detail} locale={locale} canOrganize={canOrganize} statusLabel={ts(detail.status)} onSaved={onSaved} />;
}

function EntryForm({ detail, locale, canOrganize, statusLabel, onSaved }: { detail: EntryDetail; locale: string; canOrganize: boolean; statusLabel: string; onSaved: () => void }) {
  const t = useTranslations("entries");
  const [school, setSchool] = useState(detail.school);
  const [grade, setGrade] = useState(detail.grade);
  const [categoryId, setCategoryId] = useState(detail.ageCategoryId);
  const [comps, setComps] = useState<string[]>(detail.competitionIds);
  const [certLocale, setCertLocale] = useState<"en" | "ta">(detail.certificateLocale === "ta" ? "ta" : "en");
  const [notes, setNotes] = useState(detail.notes);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [statusOpen, setStatusOpen] = useState(false);
  const [reissueOpen, setReissueOpen] = useState(false);

  const category = detail.categories.find((c) => c.id === categoryId);
  const diff = useMemo(() => diffCompetitions(detail.competitionIds, comps), [detail.competitionIds, comps]);
  const locked = lockedChanges(diff, detail.seatedByCompetition);
  const needsReason = locked.length > 0;
  const blocked = needsReason && !canOrganize;
  const withdrawn = detail.status === "WITHDRAWN";

  const changeCategory = (id: string) => {
    setCategoryId(id);
    // Competitions of the old category no longer apply; keep the ones that still do (none across categories).
    const next = detail.categories.find((c) => c.id === id);
    setComps((cur) => cur.filter((c) => next?.competitions.some((x) => x.id === c)));
  };
  const toggle = (id: string) => setComps((cur) => (cur.includes(id) ? cur.filter((c) => c !== id) : [...cur, id]));

  const save = () =>
    start(async () => {
      setError(null);
      const r = await updateEntry({ entryId: detail.id, school, grade, ageCategoryId: categoryId, competitionIds: comps, certificateLocale: certLocale, notes, reason: reason || undefined });
      if (!r.ok) return setError(r.error);
      toast.success(t("toast.saved"));
      onSaved();
    });

  const canSave = school.trim() && grade.trim() && comps.length > 0 && (!needsReason || reason.trim()) && !blocked;

  return (
    <div className="space-y-6 pb-4">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={withdrawn ? "danger" : "success"}>{statusLabel}</Pill>
        <span className="text-sm text-muted">{t(`source.${detail.source}`)}</span>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <Item label={t("sheet.indexNumber")} value={detail.indexNumber} mono />
        <Item label={t("sheet.personCode")} value={detail.person.personCode} mono />
        <Item label={t("sheet.dob")} value={detail.person.dateOfBirth} mono />
        <Item label={t("sheet.phone")} value={detail.person.phone ?? "-"} mono />
      </dl>

      <section className="space-y-4" aria-label={t("sheet.details")}>
        <Field label={t("sheet.school")} htmlFor="e-school" required>
          <Input id="e-school" className="h-11 text-base" value={school} onChange={(e) => setSchool(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("sheet.grade")} htmlFor="e-grade" required>
            <Input id="e-grade" className="h-11 text-base" value={grade} onChange={(e) => setGrade(e.target.value)} />
          </Field>
          <Field label={t("sheet.certLocale")} htmlFor="e-cert">
            <Select id="e-cert" className="h-11 text-base" value={certLocale} onChange={(e) => setCertLocale(e.target.value === "ta" ? "ta" : "en")}>
              <option value="en">{t("sheet.langEn")}</option>
              <option value="ta">{t("sheet.langTa")}</option>
            </Select>
          </Field>
        </div>
        <Field label={t("sheet.category")} htmlFor="e-cat" hint={categoryId !== detail.ageCategoryId ? t("sheet.categoryNote") : undefined}>
          <Select id="e-cat" className="h-11 text-base" value={categoryId} onChange={(e) => changeCategory(e.target.value)}>
            {detail.categories.map((c) => <option key={c.id} value={c.id}>{c.code} · {localized(locale, c.name, c.nameTa)}</option>)}
          </Select>
        </Field>

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">{t("sheet.competitions")}</legend>
          <div className="space-y-2">
            {category?.competitions.map((c) => {
              const checked = comps.includes(c.id);
              const seated = detail.seatedByCompetition[c.id];
              return (
                <label key={c.id} className="press flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] border border-border bg-card px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
                  <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={checked} onChange={() => toggle(c.id)} />
                  <span className="min-w-0 flex-1 text-sm">{localized(locale, c.name, c.nameTa)}</span>
                  {seated && <Pill tone="info">{t("sheet.seatedBadge")}</Pill>}
                </label>
              );
            })}
          </div>
          <p className="mt-1 text-xs text-muted">{t("sheet.competitionsHint")}</p>
        </fieldset>

        {needsReason && (
          <div className="space-y-2 rounded-[10px] border border-warning/30 bg-warning-soft p-3">
            <p className="text-sm text-warning">{canOrganize ? t("sheet.needsReasonSeated") : t("sheet.seatedNote")}</p>
            {canOrganize && (
              <Field label={t("sheet.reason")} htmlFor="e-reason" required={!!needsReason} hint={t("sheet.reasonHint")}>
                <Input id="e-reason" className="h-11 bg-card text-base" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
              </Field>
            )}
          </div>
        )}

        <Field label={t("sheet.notes")} htmlFor="e-notes">
          <Textarea id="e-notes" className="text-base" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
        </Field>
      </section>

      {error && <p role="alert" className="text-sm text-danger">{t(`errors.${error}`)}</p>}

      <Button size="lg" className="w-full min-h-11" loading={pending} disabled={!canSave} onClick={save}>
        {pending ? t("sheet.saving") : t("sheet.save")}
      </Button>

      <div className="grid gap-2 border-t border-border pt-4 sm:grid-cols-2">
        <Button variant="secondary" asChild className="min-h-11">
          <Link href={`/registration/people/view?id=${detail.person.id}`}><User aria-hidden />{t("sheet.viewProfile")}</Link>
        </Button>
        <Button variant="secondary" asChild className="min-h-11">
          <Link href={`/registration/slip?id=${detail.id}`} target="_blank"><Printer aria-hidden />{t("sheet.printSlip")}</Link>
        </Button>
        {canOrganize && (
          <Button variant="secondary" className="min-h-11" onClick={() => setReissueOpen(true)}><Hash aria-hidden />{t("sheet.reissue")}</Button>
        )}
        <Button variant={withdrawn ? "secondary" : "ghost"} className={withdrawn ? "min-h-11" : "min-h-11 text-danger"} onClick={() => setStatusOpen(true)}>
          {withdrawn ? <RotateCcw aria-hidden /> : <Ban aria-hidden />}{withdrawn ? t("sheet.restore") : t("sheet.withdraw")}
        </Button>
      </div>

      <StatusDialog open={statusOpen} onOpenChange={setStatusOpen} entryIds={[detail.id]} status={withdrawn ? "REGISTERED" : "WITHDRAWN"} onDone={onSaved} />
      <ReissueDialog open={reissueOpen} onOpenChange={setReissueOpen} entryId={detail.id} onDone={onSaved} />
    </div>
  );
}

function Item({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={mono ? "nums break-words font-medium" : "break-words font-medium"}>{value}</dd>
    </div>
  );
}

function ReissueDialog({ open, onOpenChange, entryId, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; entryId: string; onDone: () => void }) {
  const t = useTranslations("entries");
  const c = useTranslations("common");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const submit = () =>
    start(async () => {
      setError(null);
      const r = await reissueIndexNumber({ entryId, reason });
      if (!r.ok) return setError(r.error);
      toast.success(t("toast.reissued", { index: r.indexNumber }));
      setReason("");
      onOpenChange(false);
      onDone();
    });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={t("sheet.reissueTitle")}
      description={t("sheet.reissueDesc")}
      footer={<>
        <Button variant="secondary" onClick={() => onOpenChange(false)}>{c("cancel")}</Button>
        <Button loading={pending} disabled={reason.trim().length < 3} onClick={submit}>{t("sheet.reissueConfirm")}</Button>
      </>}
    >
      <Field label={t("sheet.reissueReason")} htmlFor="reissue-reason" required>
        <Input id="reissue-reason" className="h-11 text-base" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
      </Field>
      {error && <p role="alert" className="mt-3 text-sm text-danger">{t(`errors.${error}`)}</p>}
    </Dialog>
  );
}
