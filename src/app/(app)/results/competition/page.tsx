"use client";

import { notFound } from "next/navigation";
import { Download, Hourglass } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { ApprovalPanel, type PanelWinner } from "@/components/results/approval-panel";
import { RoundTable } from "@/components/results/round-table";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Loaded, useApi } from "@/components/setup/staff-page";
import { can, type Role } from "@/lib/auth/permissions";
import type { CompetitionResults } from "@/lib/api/results";
import { withQueryId } from "@/components/with-query-id";

function Competition({ comp, role }: { comp: CompetitionResults; role: Role }) {
  const t = useTranslations("results");

  return (
    <>
      <PageHeader
        title={comp.name}
        description={comp.category}
        crumbs={[{ label: t("crumb"), href: "/results" }, { label: comp.name }]}
        actions={<Button asChild variant="secondary"><a href={`/api/export/results?competitionId=${comp.id}`}><Download />{t("exportXlsx")}</a></Button>}
      />
      {comp.rounds.length === 0 ? (
        <EmptyState icon={<Hourglass />} title={t("detail.noRounds")} description={t("detail.noRoundsBody")} />
      ) : (
        <div className="space-y-6">
          {comp.rounds.map((round) => {
            const winners: PanelWinner[] = round.rows
              .filter((r) => r.winner && r.place !== null)
              .map((r) => ({ participationId: r.participationId, place: r.place as number, name: r.name, school: r.school, indexNumber: r.indexNumber, average: r.average }));
            return (
              <RoundTable key={round.id} round={round}>
                {round.stage !== "HEAT" ? (
                  <ApprovalPanel
                    roundId={round.id} status={round.status} approved={round.approved} needsReview={round.needsReview}
                    winners={winners} winnerPlaces={round.winnerPlaces} canApprove={can({ role }, "winners.approve")}
                    printedCertificates={round.printedCertificates}
                  />
                ) : (
                  <p className="text-sm text-muted">{t("round.heatNext")}</p>
                )}
              </RoundTable>
            );
          })}
        </div>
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
