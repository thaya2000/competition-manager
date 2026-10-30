import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LayoutDashboard } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { getDashboardSnapshot } from "@/server/queries/dashboard";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return { title: (await getTranslations("dashboard"))("title") };
}

export default async function DashboardPage() {
  const user = await requireUser();
  const t = await getTranslations("dashboard");
  const edition = await currentEdition();
  if (!edition) {
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState
          icon={<LayoutDashboard />}
          title={t("noEdition.title")}
          description={t("noEdition.desc")}
          actions={can(user, "setup.manage") ? <Button asChild className="min-h-11"><Link href="/setup/edition">{t("noEdition.action")}</Link></Button> : undefined}
        />
      </>
    );
  }
  const initial = await getDashboardSnapshot(edition, { canApprove: can(user, "winners.approve") });
  return <DashboardView initial={initial} />;
}
