"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { EditionWizard } from "@/components/setup/wizard";
import type { CloneSource, EditionRow } from "@/lib/api/setup-types";

function Wizard({ editions }: { editions: EditionRow[] }) {
  const t = useTranslations("setup.wizard");
  const locale = useLocale();
  const sources = useApi<{ items: CloneSource[] }>("/api/setup/list-clone-sources");
  // Fixed on arrival: creating the edition must not change what the open wizard shows.
  const [defaultYear] = useState(() => (editions[0]?.year ?? new Date().getFullYear() - 1) + 1);
  // The step line replaces the breadcrumb and sits above the title; Cancel leads back.
  const header = <PageHeader title={t("title")} description={t("description")} />;
  return (
    <div className="mac-page mx-auto max-w-3xl">
      {sources.data ? (
        <EditionWizard header={header} sources={sources.data.items} locale={locale} defaultYear={defaultYear} />
      ) : (
        <>
          {header}
          <Loaded query={sources}>{() => null}</Loaded>
        </>
      )}
    </div>
  );
}

export default function NewEditionPage() {
  return <StaffPage need="setup.manage">{({ editions }) => <Wizard editions={editions} />}</StaffPage>;
}
