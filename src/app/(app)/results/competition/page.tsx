"use client";

import Link from "next/link";
import { notFound } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Download, Hourglass } from "lucide-react";
import { useTranslations } from "next-intl";
import { ApprovalPanel, type PanelWinner } from "@/components/results/approval-panel";
import { RoundTable } from "@/components/results/round-table";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { Loaded, useApi } from "@/components/setup/staff-page";
import { can, type Role } from "@/lib/auth/permissions";
import type { CompetitionResults } from "@/lib/api/results";
import { withQueryId } from "@/components/with-query-id";

function Competition({ comp, role }: { comp: CompetitionResults; role: Role }) {
  const t = useTranslations("results");
  const [chosen, setChosen] = useState("");
  const round = comp.rounds.find((r) => r.id === chosen) ?? comp.rounds[0];
  const winners: PanelWinner[] = (round?.rows ?? [])
    .filter((r) => r.winner && r.place !== null)
    .map((r) => ({ participationId: r.participationId, place: r.place as number, name: r.name, school: r.school, indexNumber: r.indexNumber, average: r.average }));

  return (
    <>
      <header className="mb-3 flex flex-wrap items-center gap-3">
        <Link href="/results" aria-label={t("detail.back")} title={t("detail.back")}
          className="press flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card shadow-sm [@media(hover:hover)]:hover:bg-primary-soft">
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <h1 className="mr-1 break-words text-xl font-bold tracking-tight sm:text-2xl">{comp.name}</h1>
          <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">{comp.category}</span>
        </div>
        <Button asChild variant="secondary" className="min-h-11 rounded-full"><a href={`/api/export/results?competitionId=${comp.id}`}><Download />{t("exportXlsx")}</a></Button>
      </header>
      {!round ? (
        <EmptyState icon={<Hourglass />} title={t("detail.noRounds")} description={t("detail.noRoundsBody")} />
      ) : (
        <Tabs value={round.id} onValueChange={setChosen} items={comp.rounds.map((r) => ({ value: r.id, label: r.label, count: r.rows.length }))}>
          <div className="mt-2">
            <RoundTable key={round.id} round={round}>
              {round.stage !== "HEAT" && (
                <ApprovalPanel
                  roundId={round.id} status={round.status} approved={round.approved} needsReview={round.needsReview}
                  winners={winners} winnerPlaces={round.winnerPlaces} canApprove={can({ role }, "winners.approve")}
                  printedCertificates={round.printedCertificates}
                />
              )}
            </RoundTable>
          </div>
        </Tabs>
      )}
    </>
  );
}

function CompetitionResultsPage({ id: competitionId }: { id: string }) {
  const session = useApi<{ user: { role: Role } | null }>("/api/auth/session");
  const results = useApi<CompetitionResults>(`/api/results/get-competition-results?competitionId=${encodeURIComponent(competitionId)}`);
  return (
    <Loaded query={session}>
      {(who) => (
        <Loaded query={results}>
          {(comp) => {
            if (!comp) notFound();
            return <Competition comp={comp} role={who!.user!.role} />;
          }}
        </Loaded>
      )}
    </Loaded>
  );
}

export default withQueryId(CompetitionResultsPage);
