"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, Check, Loader2, Search } from "lucide-react";
import type { Candidate, ImportField, ImportRowResult, RowDecision, RowStatus } from "@/domain/import";
import { Pill, type Tone } from "@/components/status-badge";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ImportLookups } from "./types";

type Filter = "ALL" | RowStatus;
const TONE: Record<RowStatus, Tone> = { NEW: "success", MATCHED: "info", DUPLICATE: "warning", ERROR: "danger" };
const PAGE = 50;

const refKey = (d: RowDecision) => (d.kind === "new" ? "new" : d.kind === "person" ? `p:${d.personId}` : `r:${d.rowIndex}`);

export function ReviewStep({
  rows,
  decisions,
  lookups,
  lineOf,
  onDecide,
  onBulk,
  onFix,
  onBack,
  onNext,
  undecided,
}: {
  rows: ImportRowResult[];
  decisions: Record<number, RowDecision>;
  lookups: ImportLookups;
  lineOf: (index: number) => number;
  onDecide: (index: number, d: RowDecision) => void;
  onBulk: (mode: "new" | "closest") => void;
  onFix: (index: number, raw: Partial<Record<ImportField, string>>) => Promise<void>;
  onBack: () => void;
  onNext: () => void;
  undecided: number;
}) {
  const t = useTranslations("import");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { ALL: rows.length, NEW: 0, MATCHED: 0, DUPLICATE: 0, ERROR: 0 };
    for (const r of rows) c[r.status]++;
    return c;
  }, [rows]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (filter === "ALL" || r.status === filter) &&
        (!needle || `${r.raw.firstName} ${r.raw.lastName} ${r.raw.school}`.toLowerCase().includes(needle)),
    );
  }, [rows, filter, q]);

  const tabs: Filter[] = ["ALL", "NEW", "MATCHED", "DUPLICATE", "ERROR"];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("review.filter")}>
        {tabs.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={filter === k}
            onClick={() => { setFilter(k); setShown(PAGE); }}
            className={cn(
              "press min-h-11 rounded-full border px-4 text-sm font-medium",
              filter === k ? "border-primary bg-primary text-primary-fg" : "border-border bg-card [@media(hover:hover)]:hover:bg-primary-soft",
            )}
          >
            {t(`status.${k}`)} <span className="nums opacity-80">{counts[k]}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input
            type="search"
            value={q}
            onChange={(e) => { setQ(e.target.value); setShown(PAGE); }}
            placeholder={t("review.search")}
            aria-label={t("review.search")}
            className="min-h-11 pl-9 text-base"
          />
        </div>
        {counts.DUPLICATE > 0 && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" className="min-h-11" onClick={() => onBulk("closest")}>{t("review.bulkClosest")}</Button>
            <Button variant="secondary" className="min-h-11" onClick={() => onBulk("new")}>{t("review.bulkNew")}</Button>
          </div>
        )}
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={<Check />} title={t("review.emptyTitle")} description={t("review.emptyDesc")} />
      ) : (
        <ul className="space-y-2">
          {visible.slice(0, shown).map((r) => (
            <RowCard key={r.index} row={r} line={lineOf(r.index)} decision={decisions[r.index]} lookups={lookups} lineOf={lineOf} onDecide={onDecide} onFix={onFix} />
          ))}
        </ul>
      )}
      {visible.length > shown && (
        <div className="text-center">
          <Button variant="secondary" className="min-h-11" onClick={() => setShown((n) => n + PAGE)}>
            {t("review.showMore", { n: visible.length - shown })}
          </Button>
        </div>
      )}

      <div className="sticky bottom-0 -mx-4 flex items-center justify-between gap-2 border-t border-border bg-background/90 px-4 py-3 backdrop-blur pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <Button variant="ghost" className="min-h-11" onClick={onBack}>{t("back")}</Button>
        <div className="flex items-center gap-3">
          {undecided > 0 && <span role="status" className="text-sm text-warning">{t("review.undecided", { n: undecided })}</span>}
          <Button className="min-h-11" onClick={onNext} disabled={undecided > 0}>{t("review.next")}<ArrowRight aria-hidden /></Button>
        </div>
      </div>
    </div>
  );
}

function RowCard({
  row,
  line,
  decision,
  lookups,
  lineOf,
  onDecide,
  onFix,
}: {
  row: ImportRowResult;
  line: number;
  decision: RowDecision | undefined;
  lookups: ImportLookups;
  lineOf: (index: number) => number;
  onDecide: (index: number, d: RowDecision) => void;
  onFix: (index: number, raw: Partial<Record<ImportField, string>>) => Promise<void>;
}) {
  const t = useTranslations("import");
  const name = `${row.raw.firstName} ${row.raw.lastName}`.trim() || t("review.unnamed");
  const needsChoice = row.status === "DUPLICATE" && !decision;
  return (
    <li className={cn("rounded-[12px] border bg-card p-4", row.status === "ERROR" ? "border-danger/40" : needsChoice ? "border-warning/60" : "border-border")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words font-medium">{name}</p>
          <p className="break-words text-sm text-muted">
            <span className="nums">{t("review.line", { n: line })}</span>
            {row.raw.dateOfBirth && <> · <span className="nums">{row.raw.dateOfBirth}</span></>}
            {row.raw.school && <> · {row.raw.school}</>}
            {row.raw.category && <> · {row.raw.category}</>}
          </p>
        </div>
        <Pill tone={TONE[row.status]}>{t(`status.${row.status}`)}</Pill>
      </div>

      {row.status === "ERROR" && <ErrorFix row={row} lookups={lookups} onFix={onFix} />}

      {(row.status === "MATCHED" || row.status === "DUPLICATE") && (
        <fieldset className="mt-3 space-y-2">
          <legend className="sr-only">{t("review.choose")}</legend>
          {row.status === "DUPLICATE" && <p className="text-sm text-muted">{t("review.chooseHint")}</p>}
          {row.alreadyRegistered && <p className="text-sm text-warning">{t("review.alreadyRegistered")}</p>}
          {row.candidates.map((c) => (
            <Choice
              key={JSON.stringify(c.ref)}
              name={`d-${row.index}`}
              checked={!!decision && decision.kind !== "new" && refKey(decision) === refKey(c.ref)}
              onChange={() => onDecide(row.index, c.ref)}
              label={candidateLabel(c, lineOf, t)}
              detail={t(c.strength === "exact" ? "review.exact" : "review.likely")}
            />
          ))}
          <Choice
            name={`d-${row.index}`}
            checked={decision?.kind === "new"}
            onChange={() => onDecide(row.index, { kind: "new" })}
            label={t("review.createNew")}
          />
        </fieldset>
      )}
    </li>
  );
}

function candidateLabel(c: Candidate, lineOf: (i: number) => number, t: ReturnType<typeof useTranslations>) {
  const bits = [c.name, c.dateOfBirth, c.school].filter(Boolean).join(" · ");
  return c.ref.kind === "row" ? t("review.sameAsRow", { n: lineOf(c.ref.rowIndex), who: bits }) : t("review.useExisting", { who: bits });
}

function Choice({ name, checked, onChange, label, detail }: { name: string; checked: boolean; onChange: () => void; label: string; detail?: string }) {
  return (
    <label className={cn("flex min-h-11 cursor-pointer items-start gap-3 rounded-[8px] border px-3 py-2.5 text-sm", checked ? "border-primary bg-primary-soft" : "border-border")}>
      <input type="radio" name={name} checked={checked} onChange={onChange} className="mt-1 size-4 accent-[var(--primary)]" />
      <span className="min-w-0 break-words">
        {label}
        {detail && <span className="ml-2 text-xs text-muted">{detail}</span>}
      </span>
    </label>
  );
}

function ErrorFix({ row, lookups, onFix }: { row: ImportRowResult; lookups: ImportLookups; onFix: (index: number, raw: Partial<Record<ImportField, string>>) => Promise<void> }) {
  const t = useTranslations("import");
  const fields = [...new Set(row.issues.map((i) => i.field))];
  const [draft, setDraft] = useState<Partial<Record<ImportField, string>>>({});
  const [busy, setBusy] = useState(false);
  const val = (f: ImportField) => draft[f] ?? row.raw[f];
  const compHint = lookups.categories.find((c) => c.code.toLowerCase() === (draft.category ?? row.raw.category).trim().toLowerCase())?.competitions;

  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await onFix(row.index, draft);
        setBusy(false);
        setDraft({});
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((f) => {
          const id = `fix-${row.index}-${f}`;
          const msgs = row.issues.filter((i) => i.field === f);
          return (
            <div key={f}>
              <label htmlFor={id} className="mb-1 block text-sm font-medium">{t(`fields.${f}`)}</label>
              {f === "category" ? (
                <Select id={id} value={val(f)} aria-invalid aria-describedby={`${id}-e`} className="min-h-11 text-base" onChange={(e) => setDraft((d) => ({ ...d, [f]: e.target.value }))}>
                  <option value="">{t("map.choose")}</option>
                  {lookups.categories.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                </Select>
              ) : (
                <Input id={id} value={val(f)} aria-invalid aria-describedby={`${id}-e`} className="min-h-11 text-base" onChange={(e) => setDraft((d) => ({ ...d, [f]: e.target.value }))} />
              )}
              <p id={`${id}-e`} className="mt-1 text-xs text-danger">
                {msgs.map((m) => t(`issues.${m.code}`, { value: m.value ?? "" })).join(" ")}
              </p>
              {f === "competitions" && compHint && compHint.length > 0 && (
                <p className="mt-1 text-xs text-muted">{t("review.validCompetitions", { list: compHint.map((c) => c.code).join(", ") })}</p>
              )}
            </div>
          );
        })}
      </div>
      <Button type="submit" variant="secondary" className="min-h-11" disabled={busy || Object.keys(draft).length === 0}>
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}{t("review.recheck")}
      </Button>
    </form>
  );
}
