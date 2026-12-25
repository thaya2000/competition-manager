"use client";

import { useLocale, useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { SchemeEditor } from "@/components/schemes/editor";
import { StaffPage } from "@/components/setup/staff-page";

export default function NewSchemePage() {
  const t = useTranslations("schemes");
  const locale = useLocale();
  return (
    <StaffPage need="setup.manage">
      {({ edition }) => (
        <>
          <PageHeader title={t("newTitle")} crumbs={[{ label: t("crumbSetup") }, { label: t("title"), href: "/setup/schemes" }, { label: t("new") }]} />
          <SchemeEditor
            editionId={edition?.id ?? ""}
            editionName={(locale === "ta" && edition?.nameTa) || edition?.name || ""}
            initial={{ name: "", nameTa: "", criteria: [{ name: "", nameTa: "", description: "", maxMarks: 10, step: 0.1 }] }}
            usage={{ competitions: 0, lockedCompetitions: 0, lockedRounds: 0 }}
          />
        </>
      )}
    </StaffPage>
  );
}
