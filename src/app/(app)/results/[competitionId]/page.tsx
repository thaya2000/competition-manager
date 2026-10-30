import { notFound } from "next/navigation";
import { Download, Hourglass } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { ApprovalPanel, type PanelWinner } from "@/components/results/approval-panel";
import { RoundTable } from "@/components/results/round-table";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { getCompetitionResults } from "@/server/queries/results";

export default async function CompetitionResultsPage({ params }: { params: Promise<{ competitionId: string }> }) {
  const user = await requireUser();
  const [{ competitionId }, locale, t] = await Promise.all([params, getLocale(), getTranslations("results")]);
  const comp = await getCompetitionResults(competitionId, locale);
  if (!comp) notFound();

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
                    winners={winners} winnerPlaces={round.winnerPlaces} canApprove={can(user, "winners.approve")}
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
