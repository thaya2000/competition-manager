import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { EditionWizard } from "@/components/setup/wizard";
import { db } from "@/lib/db";
import { listCloneSources, requireSetupUser } from "@/server/queries/setup";

export default async function NewEditionPage() {
  await requireSetupUser();
  const [t, locale, sources, latest] = await Promise.all([
    getTranslations("setup.wizard"),
    getLocale(),
    listCloneSources(),
    db.edition.findFirst({ orderBy: { year: "desc" }, select: { year: true } }),
  ]);
  return (
    <div>
      <PageHeader title={t("title")} description={t("description")} crumbs={[{ label: (await getTranslations("setup.edition"))("title"), href: "/setup/edition" }, { label: t("title") }]} />
      <EditionWizard sources={sources} locale={locale} defaultYear={(latest?.year ?? new Date().getFullYear() - 1) + 1} />
    </div>
  );
}
