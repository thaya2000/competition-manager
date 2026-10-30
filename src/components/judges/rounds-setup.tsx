"use client";

import * as React from "react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Swords } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { ReasonDialog } from "@/components/reason-dialog";
import { localized } from "@/lib/i18n/localized";
import { cn } from "@/lib/utils";
import { setMarkSource } from "@/server/actions/judges";
import type { RoundJudgeSetup } from "@/server/queries/judges";

const SOURCES = ["PAPER", "DIGITAL"] as const;

/** Per-round Paper / Digital switch. DIGITAL -> PAPER needs a reason (audited). */
export function RoundsSetup({ rounds }: { rounds: RoundJudgeSetup[] }) {
  const t = useTranslations("judges");
  const locale = useLocale();
  const fmt = useFormatter();
  const [pending, start] = React.useTransition();
  const [toPaper, setToPaper] = React.useState<RoundJudgeSetup | null>(null);

  const change = (r: RoundJudgeSetup, source: "PAPER" | "DIGITAL") => {
    if (source === r.markSource) return;
    if (r.markSource === "DIGITAL" && source === "PAPER") { setToPaper(r); return; }
    start(async () => {
      const res = await setMarkSource({ roundId: r.id, source });
      if (!res.ok) toast.error(t(`errors.${res.error}`)); else toast.success(t("rounds.switched"));
    });
  };

  if (rounds.length === 0) {
    return <EmptyState icon={<Swords />} title={t("roundsEmptyTitle")} description={t("roundsEmptyDesc")} actions={<Button asChild><Link href="/competition/rounds">{t("roundsEmptyAction")}</Link></Button>} />;
  }

  const label = (r: RoundJudgeSetup) => `${localized(locale, r.competition.name, r.competition.nameTa)} · ${r.label}`;

  return (
    <>
      <ul className="grid gap-3 lg:grid-cols-2">
        {rounds.map((r) => {
          const locked = r.status === "LOCKED" || r.status === "PUBLISHED";
          return (
            <li key={r.id}>
              <Card className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-muted">{localized(locale, r.category.name, r.category.nameTa)}</p>
                    <p className="break-words font-semibold">{label(r)}</p>
                    <p className="nums mt-0.5 text-sm text-muted">
                      {r.room ? r.room.name : null}{r.room && r.scheduledAt ? " · " : null}
                      {r.scheduledAt ? fmt.dateTime(new Date(r.scheduledAt), { dateStyle: "medium", timeStyle: "short" }) : null}
                    </p>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <p className={cn("nums text-sm", r.judgeCount === 0 ? "text-warning" : "text-muted")}>
                    {r.judgeCount === 0 ? t("rounds.noJudges") : t("rounds.judgeCount", { count: r.judgeCount, target: r.defaultJudges })}
                    {r.submittedSheets > 0 ? ` · ${t("rounds.sheets", { count: r.submittedSheets })}` : ""}
                  </p>
                  <div role="radiogroup" aria-label={t("rounds.mark")} className="inline-flex rounded-[10px] border border-border bg-card p-0.5">
                    {SOURCES.map((s) => (
                      <button
                        key={s}
                        type="button"
                        role="radio"
                        aria-checked={r.markSource === s}
                        disabled={locked || pending}
                        onClick={() => change(r, s)}
                        className={cn("press min-h-11 min-w-20 rounded-[8px] px-4 text-sm font-medium disabled:opacity-60", r.markSource === s ? "bg-primary text-primary-fg shadow-sm" : "text-muted [@media(hover:hover)]:hover:text-foreground")}
                      >
                        {t(`source.${s}`)}
                      </button>
                    ))}
                  </div>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>

      <ReasonDialog
        open={!!toPaper}
        onOpenChange={(o) => { if (!o) setToPaper(null); }}
        title={toPaper ? t("rounds.toPaperTitle", { round: label(toPaper) }) : ""}
        description={t("rounds.toPaperDesc")}
        confirmLabel={t("rounds.toPaperConfirm")}
        onSubmit={async (reason) => {
          if (!toPaper) return;
          const res = await setMarkSource({ roundId: toPaper.id, source: "PAPER", reason });
          if (!res.ok) { toast.error(t(`errors.${res.error}`)); throw new Error(res.error); }
          toast.success(t("rounds.switched"));
        }}
      />
    </>
  );
}
