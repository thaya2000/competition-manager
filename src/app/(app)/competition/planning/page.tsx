import { Download, Layers, Users } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CountsMatrixView } from "@/components/planning/counts-matrix";
import { NextHint } from "@/components/planning/next-hint";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { getCountsMatrix } from "@/server/queries/planning";

export default async function CountsPage() {
  const [user, locale, t, edition] = await Promise.all([requireUser(), getLocale(), getTranslations("planning"), currentEdition()]);
  if (!can(user, "planning.manage")) return <EmptyState icon={<Layers />} title={t("noAccess")} />;
  if (!edition) return <EmptyState icon={<Layers />} title={t("noEdition")} description={t("noEditionDesc")} />;
  const m = await getCountsMatrix(edition, locale);

  return (
    <>
      <PageHeader
        title={t("counts.title")}
        description={t("counts.description", { threshold: m.threshold })}
        actions={
          m.grandTotal > 0 && (
            <Button asChild variant="secondary">
              <a href="/api/export/counts" download>
                <Download aria-hidden /> {t("counts.export")}
              </a>
            </Button>
          )
        }
      />
      {m.rows.length === 0 ? (
        <EmptyState
          icon={<Layers />}
          title={t("counts.emptyTitle")}
          description={t("counts.emptyDesc")}
          actions={<Button asChild><Link href="/setup/categories">{t("counts.emptyAction")}</Link></Button>}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:max-w-md">
            <StatCard label={t("counts.participations")} value={m.grandTotal} icon={<Users />} />
            <StatCard label={t("counts.competitions")} value={m.columns.length} icon={<Layers />} />
          </div>
          {m.grandTotal === 0 && <p className="rounded-[12px] border border-dashed border-border px-5 py-4 text-sm text-muted">{t("counts.noEntries")}</p>}
          <CountsMatrixView m={m} />
          <p className="text-xs text-muted">{t("counts.legend", { threshold: m.threshold })}</p>
        </div>
      )}
      <NextHint href="/competition/rounds" label={t("counts.next")} />
    </>
  );
}
