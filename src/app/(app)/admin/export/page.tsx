"use client";

import { CalendarX, ShieldAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { ExportButton } from "@/components/admin/export-button";
import { PageHeader } from "@/components/page-header";
import { StaffPage } from "@/components/setup/staff-page";
import { EmptyState } from "@/components/states";
import { Card, CardContent } from "@/components/ui/card";
import type { EditionRow } from "@/lib/api/setup-types";

function Export({ edition }: { edition: EditionRow | null }) {
  const t = useTranslations("admin.export");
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

export default function ExportPage() {
  return <StaffPage need="users.manage">{({ edition }) => <Export edition={edition} />}</StaffPage>;
}
