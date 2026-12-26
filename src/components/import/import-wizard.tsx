"use client";

import { useCallback, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Columns3, FileText, ListChecks, ShieldCheck, UploadCloud } from "lucide-react";
import {
  IMPORT_FIELDS,
  defaultDecision,
  markInFileDuplicates,
  reconcileDecisions,
  summarizeImport,
  type ImportField,
  type ImportRowResult,
  type RawRow,
  type RowDecision,
} from "@/domain/import";
import { ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { commitChunkAction, finishImportAction, startImportAction, validateRowsAction } from "@/lib/api/registration";
import type { ReportRow } from "@/domain/import/report";
import { ConfirmStep, ReportStep, type CommitState } from "./confirm-step";
import { Stepper } from "@/components/stepper";

const STEP_ORDER = ["upload", "map", "review", "confirm", "report"] as const;
type StepKey = (typeof STEP_ORDER)[number];
const ICONS = { upload: UploadCloud, map: Columns3, review: ListChecks, confirm: ShieldCheck, report: FileText };
import { MapStep } from "./map-step";
import { ReviewStep } from "./review-step";
import type { ImportLookups, Mapping, ParsedUpload } from "./types";
import { UploadStep } from "./upload-step";

const CHUNK = 200;

export function ImportWizard({ lookups, history }: { lookups: ImportLookups; history: React.ReactNode }) {
  const t = useTranslations("import");
  const [step, setStep] = useState<StepKey>("upload");
  const [parsed, setParsed] = useState<ParsedUpload | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [results, setResults] = useState<ImportRowResult[]>([]);
  const [decisions, setDecisions] = useState<Record<number, RowDecision>>({});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [commit, setCommit] = useState<CommitState>({ phase: "idle", done: 0, total: 0 });
  const [batchId, setBatchId] = useState<string | null>(null);
  const [report, setReport] = useState<ReportRow[]>([]);
  const [previouslyDone, setPreviouslyDone] = useState(false);

  const steps = useMemo(() => STEP_ORDER.map((k) => ({ key: k, label: t(`steps.${k}`), icon: ICONS[k] })), [t]);
  const lineOf = useCallback((index: number) => index, []);
  const summary = useMemo(() => summarizeImport(results, decisions), [results, decisions]);

  function reset() {
    setStep("upload");
    setParsed(null);
    setMapping(null);
    setResults([]);
    setDecisions({});
    setCommit({ phase: "idle", done: 0, total: 0 });
    setBatchId(null);
    setReport([]);
    setPreviouslyDone(false);
    setFailed(false);
  }

  const rawFor = useCallback((cells: string[], m: Mapping): RawRow => {
    return Object.fromEntries(IMPORT_FIELDS.map((f) => [f, m[f] === null ? "" : (cells[m[f] as number] ?? "").trim()])) as RawRow;
  }, []);

  async function runValidation() {
    if (!parsed || !mapping) return;
    setBusy(true);
    setFailed(false);
    const all = parsed.rows.map((r) => ({ index: r.line, raw: rawFor(r.cells, mapping) }));
    const out: ImportRowResult[] = [];
    setProgress({ done: 0, total: all.length });
    for (let i = 0; i < all.length; i += CHUNK) {
      const res = await validateRowsAction({ rows: all.slice(i, i + CHUNK) });
      if (!res.ok) {
        setBusy(false);
        setProgress(null);
        setFailed(true);
        return;
      }
      out.push(...res.rows);
      setProgress({ done: Math.min(i + CHUNK, all.length), total: all.length });
    }
    const marked = markInFileDuplicates(out);
    setResults(marked);
    setDecisions(reconcileDecisions(marked, {}));
    setBusy(false);
    setProgress(null);
    setStep("review");
  }

  async function fixRow(index: number, patch: Partial<Record<ImportField, string>>) {
    const row = results.find((r) => r.index === index);
    if (!row) return;
    const res = await validateRowsAction({ rows: [{ index, raw: { ...row.raw, ...patch } }] });
    if (!res.ok) return;
    const next = markInFileDuplicates(results.map((r) => (r.index === index ? res.rows[0] : r)));
    setResults(next);
    setDecisions((d) => reconcileDecisions(next, d));
  }

  function bulk(mode: "new" | "closest") {
    setDecisions((d) => {
      const out = { ...d };
      for (const r of results) {
        if (r.status !== "DUPLICATE" || out[r.index]) continue;
        out[r.index] = mode === "new" ? { kind: "new" } : (r.candidates[0]?.ref ?? { kind: "new" });
      }
      return out;
    });
  }

  async function startImport() {
    if (!parsed) return;
    setCommit((c) => ({ ...c, phase: "running", error: undefined, total: results.length }));
    const start = await startImportAction({ fileName: parsed.fileName, fileHash: parsed.fileHash, rowCount: results.length });
    if (!start.ok) return setCommit({ phase: "failed", done: 0, total: results.length, error: start.error });
    setBatchId(start.batchId);
    if (start.existing === "DONE") {
      setPreviouslyDone(true);
      setCommit({ phase: "idle", done: 0, total: 0 });
      setStep("report");
      return;
    }
    const rows = results.map((r) => ({ index: r.index, raw: r.raw, decision: decisions[r.index] ?? defaultDecision(r) ?? ({ kind: "new" } as RowDecision) }));
    const persons: Record<number, string> = {};
    const collected: ReportRow[] = [];
    for (let i = 0; i < rows.length; i += CHUNK) {
      const res = await commitChunkAction({ batchId: start.batchId, rows: rows.slice(i, i + CHUNK), knownPersons: persons });
      if (!res.ok) return setCommit({ phase: "failed", done: i, total: rows.length, error: res.error });
      Object.assign(persons, res.persons);
      collected.push(...res.rows);
      setCommit({ phase: "running", done: Math.min(i + CHUNK, rows.length), total: rows.length });
    }
    const fin = await finishImportAction({ batchId: start.batchId });
    if (!fin.ok) return setCommit({ phase: "failed", done: rows.length, total: rows.length, error: fin.error });
    setReport(collected);
    setCommit({ phase: "idle", done: 0, total: 0 });
    setStep("report");
  }

  return (
    <div>
      <Stepper className="mac-dotted mb-4" steps={steps} current={STEP_ORDER.indexOf(step)} />
      {step === "upload" && (
        <UploadStep
          aside={history}
          lookups={lookups}
          onParsed={(p) => {
            setParsed(p);
            setMapping(p.mapping);
            setStep("map");
          }}
        />
      )}
      {step === "map" && parsed && mapping && (
        <>
          {failed && <div className="mb-4"><ErrorState title={t("validateFailed")} action={<Button className="min-h-11" onClick={runValidation}>{t("retry")}</Button>} /></div>}
          <MapStep parsed={parsed} mapping={mapping} onChange={setMapping} onBack={reset} onNext={runValidation} busy={busy} progress={progress} />
        </>
      )}
      {step === "review" && (
        <ReviewStep
          rows={results}
          decisions={decisions}
          lookups={lookups}
          lineOf={lineOf}
          onDecide={(i, d) => setDecisions((cur) => ({ ...cur, [i]: d }))}
          onBulk={bulk}
          onFix={fixRow}
          onBack={() => setStep("map")}
          onNext={() => setStep("confirm")}
          undecided={summary.undecided}
        />
      )}
      {step === "confirm" && <ConfirmStep summary={summary} commit={commit} onBack={() => setStep("review")} onStart={startImport} />}
      {step === "report" && batchId && <ReportStep batchId={batchId} rows={report} previouslyDone={previouslyDone} onAnother={reset} />}
    </div>
  );
}
