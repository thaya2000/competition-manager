"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCheck, ChevronDown, Download, ExternalLink, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/states";
import { Pill } from "@/components/status-badge";
import { parseRunLabel } from "@/domain";
import { markBatchPrinted } from "@/lib/api/certificates";

export type BatchRow = {
  id: string;
  label: string | null;
  kind: "WINNER" | "PARTICIPATION" | null;
  count: number;
  createdAt: string;
  printed: boolean;
  printRuns: number;
  log: { at: string; actor: string; action: string }[];
};

export function BatchesList({ batches, onGenerateHref }: { batches: BatchRow[]; onGenerateHref: string }) {
  const t = useTranslations("certificates.batches");
  const tk = useTranslations("certificates.kind");
  const f = useFormatter();
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (batches.length === 0) {
    return (
      <EmptyState
        icon={<ScrollText />}
        title={t("emptyTitle")}
        description={t("emptyDesc")}
        actions={<Button asChild><Link href={onGenerateHref}>{t("emptyAction")}</Link></Button>}
      />
    );
  }

  // Batches of one over-50 run share a label base ("Winners (1/3)", "Winners (2/3)", ...).
  function runIds(b: BatchRow): string[] {
    const run = parseRunLabel(b.label);
    if (!run) return [];
    return batches.filter((o) => o.kind === b.kind && (() => { const p = parseRunLabel(o.label); return p && p.base === run.base && p.parts === run.parts; })()).map((o) => o.id);
  }

  function mark(id: string) {
    setBusyId(id);
    setError(null);
    start(async () => {
      try {
        const r = await markBatchPrinted(id);
        if (!r.ok) setError(t("failed"));
      } catch {
        setError(t("failed"));
      } finally {
        setBusyId(null);
      }
    });
  }

  return (
    <div className="space-y-3">
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <ul className="space-y-3">
        {batches.map((b) => (
          <li key={b.id}>
            <Card className="p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="break-words text-base font-semibold">{b.label || t("unlabelled")}</h3>
                    {b.kind && <Pill tone={b.kind === "WINNER" ? "gold" : "info"}>{tk(b.kind)}</Pill>}
                    {b.printed ? <Pill tone="success">{b.printRuns > 1 ? t("printedTimes", { count: b.printRuns }) : t("printed")}</Pill> : <Pill tone="neutral">{t("notPrinted")}</Pill>}
                  </div>
                  <p className="nums mt-1 text-sm text-muted">
                    {t("count", { count: b.count })} · {t("created", { date: f.dateTime(new Date(b.createdAt), { dateStyle: "medium", timeStyle: "short" }) })}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="secondary" className="min-h-11">
                    <a href={`/api/print/certificates/${b.id}/pdf`}><Download aria-hidden />{t("download")}</a>
                  </Button>
                  {runIds(b).length > 1 && (
                    <Button asChild variant="secondary" className="min-h-11">
                      <a href={`/api/certificates/zip?ids=${runIds(b).join(",")}`}><Download aria-hidden />{t("downloadRun", { count: runIds(b).length })}</a>
                    </Button>
                  )}
                  <Button asChild variant="secondary" className="min-h-11">
                    <a href={`/api/print/certificates/${b.id}/pdf?inline=1`} target="_blank" rel="noopener"><ExternalLink aria-hidden />{t("openPrint")}</a>
                  </Button>
                  <Button className="min-h-11" variant={b.printed ? "secondary" : "primary"} loading={pending && busyId === b.id} onClick={() => mark(b.id)}>
                    <CheckCheck aria-hidden />
                    {b.printed ? t("markReprinted") : t("markPrinted")}
                  </Button>
                </div>
              </div>
              {b.log.length > 0 && (
                <details className="group mt-3 border-t border-border pt-3">
                  <summary className="press flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-medium text-muted">
                    <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
                    {t("log")}
                  </summary>
                  <ul className="mt-1 space-y-1 text-sm text-muted">
                    {b.log.map((l, i) => (
                      <li key={i} className="nums">
                        {f.dateTime(new Date(l.at), { dateStyle: "medium", timeStyle: "short" })} · {l.action === "certificate.batch.print" ? t("logPrint", { actor: l.actor }) : t("logCreate", { actor: l.actor })}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
