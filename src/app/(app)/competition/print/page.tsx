import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Layers } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { PrintCenter } from "@/components/print/print-center";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { getPrintOptions } from "@/server/queries/print";

export default async function PrintCenterPage() {
  const user = await requireUser();
  if (!can(user, "planning.manage")) redirect("/dashboard");
  const [t, locale, edition] = await Promise.all([getTranslations("print"), getLocale(), currentEdition()]);
  const lang = locale === "ta" ? "ta" : "en";
  const header = <PageHeader title={t("title")} description={t("description")} crumbs={[{ label: t("crumb") }, { label: t("title") }]} />;

  if (!edition) {
    return (
      <>
        {header}
        <EmptyState icon={<Layers />} title={t("noEdition.title")} description={t("noEdition.desc")} />
      </>
    );
  }
  const options = await getPrintOptions(edition.id, lang);
  const hasRounds = options.some((c) => c.competitions.some((k) => k.rounds.length > 0));
  return (
    <>
      {header}
      {hasRounds ? (
        <PrintCenter editionId={edition.id} options={options} defaultLocale={lang} />
      ) : (
        <EmptyState
          icon={<Layers />}
          title={t("empty.title")}
          description={t("empty.desc")}
          actions={<Button asChild><Link href="/competition/rounds">{t("empty.action")}</Link></Button>}
        />
      )}
    </>
  );
}
