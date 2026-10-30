"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, Download, RotateCw } from "lucide-react";
import type { ImportSummary } from "@/domain/import";
import type { ReportRow } from "@/server/services/importer";
import { Pill, type Tone } from "@/components/status-badge";
import { ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";

export type CommitState = { phase: "idle" | "running" | "failed"; done: number; total: number; error?: string };

export function ConfirmStep({
  summary,
  commit,
  onBack,
  onStart,
}: {
  summary: ImportSummary;
  commit: CommitState;
  onBack: () => void;
  onStart: () => void;
}) {
  const t = useTranslations("import.confirm");
  const tc = useTranslations("import");
  const running = commit.phase === "running";
  const importable = summary.createPeople + summary.linkPeople;
  const items: { key: "createPeople" | "linkPeople" | "alreadyRegistered" | "errors"; tone: Tone }[] = [
    { key: "createPeople", tone: "success" },
    { key: "linkPeople", tone: "info" },
    { key: "alreadyRegistered", tone: "neutral" },
    { key: "errors", tone: "danger" },
  ];
  const pct = commit.total ? Math.round((commit.done / commit.total) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="rounded-[12px] border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-semibold">{t("title", { n: summary.total })}</h2>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          {items.map(({ key, tone }) => (
            <div key={key} className="flex items-center justify-between gap-3 rounded-[8px] border border-border p-3">
              <div className="min-w-0">
                <dt className="text-sm font-medium">{t(`count.${key}`)}</dt>
                <dd className="text-xs text-muted">{t(`countHint.${key}`)}</dd>
              </div>
              <Pill tone={tone}><span className="nums">{summary[key]}</span></Pill>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-sm text-muted">{t("note")}</p>
      </div>

      {running && (
        <div role="status" aria-live="polite" className="rounded-[12px] border border-border bg-card p-4">
          <div className="mb-2 flex justify-between text-sm"><span>{t("running")}</span><span className="nums">{commit.done} / {commit.total}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-border/60"><div className="h-full bg-primary transition-[width]" style={{ width: `${pct}%` }} /></div>
        </div>
      )}
      {commit.phase === "failed" && (
        <ErrorState
          title={t("failedTitle")}
          description={t(`failed.${commit.error ?? "failed"}`, { done: commit.done, total: commit.total })}
          action={<Button className="min-h-11" onClick={onStart}><RotateCw aria-hidden />{t("resume")}</Button>}
        />
      )}

      <div className="sticky bottom-0 -mx-4 flex items-center justify-between gap-2 border-t border-border bg-background/90 px-4 py-3 backdrop-blur pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <Button variant="ghost" className="min-h-11" onClick={onBack} disabled={running}>{tc("back")}</Button>
        <Button className="min-h-11" onClick={onStart} loading={running} disabled={summary.undecided > 0 || commit.phase === "failed"}>
          {t("start", { n: importable })}<ArrowRight aria-hidden />
        </Button>
      </div>
    </div>
  );
}

export function ReportStep({ batchId, rows, previouslyDone, onAnother }: { batchId: string; rows: ReportRow[]; previouslyDone: boolean; onAnother: () => void }) {
  const t = useTranslations("import.report");
  const count = (o: ReportRow["outcome"]) => rows.filter((r) => r.outcome === o).length;
  const tones: Record<ReportRow["outcome"], Tone> = { CREATED: "success", LINKED: "info", SKIPPED: "neutral", ERROR: "danger" };
  const problems = rows.filter((r) => r.outcome === "SKIPPED" || r.outcome === "ERROR");

  return (
    <div className="space-y-4">
      <div className="rounded-[12px] border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-semibold">{previouslyDone ? t("titleAgain") : t("title")}</h2>
        {rows.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {(["CREATED", "LINKED", "SKIPPED", "ERROR"] as const).map((o) => (
              <Pill key={o} tone={tones[o]}>{t(`outcome.${o}`)}: <span className="nums">{count(o)}</span></Pill>
            ))}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild className="min-h-11"><a href={`/api/import/report/${batchId}`}><Download aria-hidden />{t("download")}</a></Button>
          <Button variant="secondary" className="min-h-11" onClick={onAnother}>{t("another")}</Button>
        </div>
      </div>

      {problems.length > 0 && (
        <div className="rounded-[12px] border border-border bg-card">
          <h3 className="border-b border-border p-4 font-semibold">{t("attention")}</h3>
          <ul className="divide-y divide-border">
            {problems.slice(0, 100).map((r) => (
              <li key={r.index} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span className="min-w-0 break-words"><span className="nums text-muted">#{r.index}</span> {r.name}</span>
                <span className="text-muted">{r.reason ? t(`reasons.${r.reason}`) : t(`outcome.${r.outcome}`)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-sm text-muted">
        {t("next")}{" "}
        <Link href="/registration/entries" className="font-medium text-primary underline">{t("nextEntries")}</Link>
      </p>
    </div>
  );
}
