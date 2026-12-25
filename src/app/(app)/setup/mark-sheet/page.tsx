"use client";

import { useLocale, useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { MarkSheetDesigner } from "@/components/print/mark-sheet-designer";
import { NoEdition } from "@/components/setup/no-edition";
import { StaffPage } from "@/components/setup/staff-page";

export default function MarkSheetDesignPage() {
  const t = useTranslations("print.design");
  const locale = useLocale();
  return (
    <StaffPage need="setup.manage">
      {({ edition }) => (
        <>
          <PageHeader title={t("pageTitle")} description={t("pageDescription")} />
          {edition ? <MarkSheetDesigner key={edition.id} editionId={edition.id} editionName={(locale === "ta" && edition.nameTa) || edition.name} /> : <NoEdition />}
        </>
      )}
    </StaffPage>
  );
}
