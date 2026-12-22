"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Layers } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { PrintCenter } from "@/components/print/print-center";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import type { PrintOptions } from "@/lib/api/planning-types";

function Options({ editionId }: { editionId: string }) {
  const t = useTranslations("print");
  const lang = useLocale() === "ta" ? "ta" : "en";
  const query = useApi<PrintOptions>(`/api/print/get-print-options?editionId=${editionId}&locale=${lang}`);
  return (
    <Loaded query={query}>
      {(options) =>
        options!.some((c) => c.competitions.some((k) => k.rounds.length > 0)) ? (
          <PrintCenter editionId={editionId} options={options!} defaultLocale={lang} />
        ) : (
          <EmptyState
            icon={<Layers />}
            title={t("empty.title")}
            description={t("empty.desc")}
            actions={<Button asChild><Link href="/competition/rounds">{t("empty.action")}</Link></Button>}
          />
        )
      }
    </Loaded>
  );
}

export default function PrintCenterPage() {
  const t = useTranslations("print");
  return (
    <StaffPage need="planning.manage">
      {({ edition }) => (
        <>
          <PageHeader title={t("title")} description={t("description")} crumbs={[{ label: t("crumb") }, { label: t("title") }]} />
          {edition ? <Options editionId={edition.id} /> : <EmptyState icon={<Layers />} title={t("noEdition.title")} description={t("noEdition.desc")} />}
        </>
      )}
    </StaffPage>
  );
}
