"use client";

import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { NoEdition } from "@/components/setup/no-edition";
import { SettingsForm } from "@/components/setup/settings-form";
import { StaffPage } from "@/components/setup/staff-page";
import type { EditionRow } from "@/lib/api/setup-types";

function Settings({ edition }: { edition: EditionRow | null }) {
  const t = useTranslations("setup.settings");
  if (!edition) return (<div><PageHeader title={t("title")} /><NoEdition /></div>);
  return (
    <div>
      <PageHeader title={t("title")} description={t("description", { year: edition.year })} />
      <Card className="max-w-2xl">
        <CardContent className="sm:p-8">
          <SettingsForm
            key={edition.id}
            editionId={edition.id}
            year={edition.year}
            initial={{
              indexPattern: edition.indexPattern,
              sequenceScope: edition.sequenceScope,
              rankingMode: edition.rankingMode,
              formatThreshold: edition.formatThreshold,
              participationCertsForAbsent: edition.participationCertsForAbsent,
              publicResultsEnabled: edition.publicResultsEnabled,
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  return <StaffPage need="setup.manage">{({ edition }) => <Settings edition={edition} />}</StaffPage>;
}
