"use client";

import { ArrowRight, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";
import { AdvancementPanel } from "@/components/planning/advancement-panel";
import { RoundPlanner } from "@/components/planning/round-planner";
import { PageHeader } from "@/components/page-header";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { DEFAULT_ADVANCE, planLockState, suggestFormat } from "@/domain/planning";
import { can, type Role } from "@/lib/auth/permissions";
import type { HeatBlock, PlannerData } from "@/lib/api/planning-types";
import { withQueryId } from "@/components/with-query-id";

function Planner({ data, heats, role }: { data: PlannerData; heats: HeatBlock[]; role: Role }) {
  const t = useTranslations("planning");
  const { competition: c, rounds, participants, threshold } = data;
  // without a chosen format the rounds are the automatic single one
  const format = c.format ?? (rounds.length ? "SINGLE" : suggestFormat(participants.length, threshold));
  const lock = planLockState(rounds);
  // an automatic round nobody was seated in holds no list of its own: the planner fills it with everyone
  const planned = rounds
    .filter((r) => r.stage !== "FINAL" && (c.format || r.status !== "DRAFT" || r.participationIds.length > 0))
    .sort((a, b) => a.sequence - b.sequence);
  // the final is booked early for the timetable; it counts as made only once people are in it
  const final = rounds.find((r) => r.stage === "FINAL" && r.participationIds.length > 0) ?? null;
  const advance = c.advancePerHeat ?? DEFAULT_ADVANCE;

  const header = (actions?: React.ReactNode) => (
    <PageHeader
      title={c.name}
      crumbs={[
        { label: t("counts.title"), href: "/competition/planning" },
        { label: c.category.name },
        { label: c.name },
      ]}
      actions={actions}
    />
  );

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col [&>header]:mb-3 [&>header]:shrink-0 [&>header_nav]:mb-0.5">
      {participants.length === 0 ? (
        <>
          {header()}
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
        </>
      ) : (
        <RoundPlanner
          // remount when the saved plan changes so the client state follows the server
          key={rounds.map((r) => `${r.id}:${r.participationIds.length}:${r.advanceCount}`).join("|") + c.format + c.advancePerHeat}
          competitionId={c.id}
          initialScheme={data.schemeId}
          schemes={data.schemes}
          participants={participants}
          threshold={threshold}
          initialFormat={format}
          initialAdvance={advance}
          initialHeats={planned.map((r) => r.participationIds)}
          initialHeatAdvance={planned.map((r) => r.advanceCount)}
          lock={lock}
          finalStatus={final?.status ?? null}
          savedHeats={c.format === "HEATS_FINAL" ? planned.map((r) => ({ id: r.id, status: r.status })) : []}
          canConfirm={can({ role }, "advancement.confirm")}
          header={header}
          next={
            rounds.length > 0 && (
              <Button asChild variant="secondary" className="min-h-11 rounded-full px-4">
                <Link href="/competition/seating">{t("planner.nextShort")}<ArrowRight aria-hidden /></Link>
              </Button>
            )
          }
        >
          {c.format === "HEATS_FINAL" && heats.length > 0 && (
            <AdvancementPanel
              competitionId={c.id}
              heats={heats}
              defaultAdvance={advance}
              finalStatus={final?.status ?? null}
              canConfirm={can({ role }, "advancement.confirm")}
            />
          )}
        </RoundPlanner>
      )}
    </div>
  );
}

function Load({ id, role }: { id: string; role: Role }) {
  const data = useApi<PlannerData>(`/api/planning/get-planner-data?competitionId=${encodeURIComponent(id)}`);
  const heats = useApi<HeatBlock[]>(`/api/planning/get-heat-blocks?competitionId=${encodeURIComponent(id)}`);
  return (
    <Loaded query={data}>
      {(d) => {
        if (!d) notFound();
        return <Loaded query={heats}>{(h) => <Planner data={d} heats={h ?? []} role={role} />}</Loaded>;
      }}
    </Loaded>
  );
}

function RoundPlannerPage({ id: competitionId }: { id: string }) {
  return <StaffPage need="planning.manage">{({ role }) => <Load id={competitionId} role={role} />}</StaffPage>;
}

export default withQueryId(RoundPlannerPage);
