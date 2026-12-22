"use client";

import { editionLabel } from "@/domain/editionLabel";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Layers, ClipboardList, Gavel, Users, LayoutDashboard } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { can, type Role } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";
import { AlertsPanel } from "./alerts-panel";
import { AnimatedNumber } from "./animated-number";
import { CertificatesCard } from "./certificates-card";
import { DashboardSkeleton } from "./dashboard-skeleton";
import { Charts } from "./charts";
import { formatClock, useL } from "./hooks";
import { AwaitingApproval, LiveResults } from "./live-results";
import { MarkingTable } from "./marking-table";
import { PipelineStrip } from "./pipeline-strip";
import type { DashboardSnapshot } from "@/lib/api/dashboard-types";

/** `null` when there is no edition yet. */
async function fetchSnapshot(): Promise<DashboardSnapshot | null> {
  const res = await fetch("/api/dashboard", { cache: "no-store" });
  if (res.status === 404) return null;
  if (res.status === 401) window.location.assign("/login");
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

function NoEdition() {
  const t = useTranslations("dashboard");
  const { data: role } = useQuery({
    queryKey: ["session-role"],
    queryFn: async () => ((await (await fetch("/api/auth/session")).json()) as { user: { role: Role } | null }).user?.role ?? null,
  });
  return (
    <>
      <PageHeader title={t("title")} />
      <EmptyState
        icon={<LayoutDashboard />}
        title={t("noEdition.title")}
        description={t("noEdition.desc")}
        actions={role && can({ role }, "setup.manage") ? <Button asChild className="min-h-11"><Link href="/setup/edition">{t("noEdition.action")}</Link></Button> : undefined}
      />
    </>
  );
}

export const POLL_MS = 10_000;

export function DashboardView() {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const l = useL();
  const { data, isError, refetch, dataUpdatedAt } = useQuery({
    queryKey: ["dashboard"],
    queryFn: fetchSnapshot,
    refetchInterval: POLL_MS,
    staleTime: POLL_MS / 2,
  });

  if (data === undefined) {
    if (!isError) return <DashboardSkeleton />;
    return <ErrorState title={t("error.title")} description={t("error.desc")} action={<Button onClick={() => refetch()} className="min-h-11">{t("error.retry")}</Button>} />;
  }
  if (data === null) return <NoEdition />;

  const { stats } = data;
  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("subtitle", { name: editionLabel(data.edition.year, l(data.edition.name)) })}
        actions={
          <p role="status" className="nums inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm text-muted shadow-sm">
            <span className={cn("size-2 rounded-full", isError ? "bg-warning" : "bg-success motion-safe:animate-pulse")} aria-hidden />
            <span className={cn("font-medium", isError ? "text-warning" : "text-foreground")}>{isError ? t("reconnecting") : t("live")}</span>
            <span aria-hidden>·</span>
            {t("updatedAt", { time: formatClock(dataUpdatedAt || data.generatedAt, locale, data.tz, true) })}
          </p>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
        <StatCard
          label={t("hero.registered")}
          value={<AnimatedNumber value={stats.registered} />}
          delta={stats.registeredToday > 0 ? t("hero.registeredToday", { count: stats.registeredToday }) : t("hero.noneToday")}
          icon={<Users />}
        />
        <StatCard label={t("hero.participations")} value={<AnimatedNumber value={stats.participations} />} icon={<ClipboardList />} />
        <StatCard label={t("hero.competitions")} value={<AnimatedNumber value={stats.competitions} />} icon={<Layers />} />
        <StatCard label={t("hero.judges")} value={<AnimatedNumber value={stats.judgesActive} />} icon={<Gavel />} />
      </div>

      <PipelineStrip pipeline={data.pipeline} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <LiveResults cards={data.live} />
        <div className="space-y-6">
          {data.canApprove && <AwaitingApproval items={data.awaiting} />}
          <AlertsPanel alerts={data.alerts} />
        </div>
      </div>

      <MarkingTable rows={data.marking} tz={data.tz} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Charts charts={data.charts} />
        <CertificatesCard rows={data.certificates} />
      </div>
    </div>
  );
}
