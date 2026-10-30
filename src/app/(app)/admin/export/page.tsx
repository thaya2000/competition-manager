import { redirect } from "next/navigation";
import { CalendarX, ShieldAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ExportButton } from "@/components/admin/export-button";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Card, CardContent } from "@/components/ui/card";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";

export default async function ExportPage() {
  const user = await requireUser();
  if (!can(user, "users.manage")) redirect("/dashboard");
  const t = await getTranslations("admin.export");
  const edition = await currentEdition();
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {!edition ? (
        <EmptyState icon={<CalendarX />} title={t("noEdition")} description={t("noEditionDesc")} />
      ) : (
        <Card className="max-w-2xl">
          <CardContent className="space-y-5">
            <p className="text-sm"><span className="text-muted">{t("edition")}: </span><span className="font-medium">{edition.year} · {edition.name}</span></p>
            <div className="flex gap-3 rounded-[8px] bg-warning-soft p-3 text-sm"><ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden /><div><p>{t("sensitive")}</p><p className="mt-1 text-muted">{t("excluded")}</p></div></div>
            <ExportButton editionId={edition.id} />
            <p className="text-sm text-muted">{t("next")}</p>
          </CardContent>
        </Card>
      )}
    </>
  );
}
