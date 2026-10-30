import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { NoEdition } from "@/components/setup/no-edition";
import { SettingsForm } from "@/components/setup/settings-form";
import { currentEdition } from "@/lib/edition";
import { requireSetupUser } from "@/server/queries/setup";

export default async function SettingsPage() {
  await requireSetupUser();
  const [t, edition] = await Promise.all([getTranslations("setup.settings"), currentEdition()]);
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
