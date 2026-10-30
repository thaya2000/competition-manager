import { Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AdvancementPanel } from "@/components/planning/advancement-panel";
import { NextHint } from "@/components/planning/next-hint";
import { RoundPlanner } from "@/components/planning/round-planner";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getPlannerData, loadHeatBlocks, planLockState, suggestFormat } from "@/server/queries/planning";

export default async function RoundPlannerPage({ params }: { params: Promise<{ competitionId: string }> }) {
  const { competitionId } = await params;
  const [user, locale, t] = await Promise.all([requireUser(), getLocale(), getTranslations("planning")]);
  if (!can(user, "planning.manage")) return <EmptyState icon={<Users />} title={t("noAccess")} />;
  const data = await getPlannerData(competitionId, locale);
  if (!data) notFound();

  const { competition: c, rounds, participants, threshold } = data;
  const format = c.format ?? suggestFormat(participants.length, threshold);
  const lock = planLockState(rounds);
  const planned = rounds.filter((r) => r.stage !== "FINAL").sort((a, b) => a.sequence - b.sequence);
  const final = rounds.find((r) => r.stage === "FINAL") ?? null;
  const heats = c.format === "HEATS_FINAL" ? await loadHeatBlocks(db, c.id, locale) : [];
  const advance = c.advancePerHeat ?? 2;

  return (
    <>
      <PageHeader
        title={c.name}
        description={t("planner.description", { category: c.category.name, count: participants.length })}
        crumbs={[
          { label: t("counts.title"), href: "/competition/planning" },
          { label: c.category.name },
          { label: c.name },
        ]}
      />
      {participants.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={t("planner.emptyTitle")}
          description={t("planner.emptyDesc")}
          actions={
            <>
              <Button asChild><Link href="/registration/register">{t("planner.emptyAction")}</Link></Button>
              <Button asChild variant="secondary"><Link href="/competition/planning">{t("planner.backToCounts")}</Link></Button>
            </>
          }
        />
      ) : (
        <RoundPlanner
          // remount when the saved plan changes so the client state follows the server
          key={rounds.map((r) => `${r.id}:${r.participationIds.length}:${r.advanceCount}`).join("|") + c.format}
          competitionId={c.id}
          participants={participants}
          threshold={threshold}
          initialFormat={format}
          initialAdvance={advance}
          initialHeats={planned.map((r) => r.participationIds)}
          initialHeatAdvance={planned.map((r) => r.advanceCount)}
          lock={lock}
        />
      )}
      {c.format === "HEATS_FINAL" && heats.length > 0 && (
        <AdvancementPanel
          competitionId={c.id}
          heats={heats}
          defaultAdvance={advance}
          finalStatus={final?.status ?? null}
          canConfirm={can(user, "advancement.confirm")}
        />
      )}
      {rounds.length > 0 && <NextHint href="/competition/seating" label={t("planner.next")} />}
    </>
  );
}
