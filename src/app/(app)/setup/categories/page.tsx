import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { CategoriesBoard } from "@/components/setup/categories-board";
import { NoEdition } from "@/components/setup/no-edition";
import { currentEdition } from "@/lib/edition";
import { getCategoryTree, listSchemeOptions, requireSetupUser } from "@/server/queries/setup";

export default async function CategoriesPage() {
  await requireSetupUser();
  const [t, locale, edition] = await Promise.all([getTranslations("setup.categories"), getLocale(), currentEdition()]);
  if (!edition) return (<div><PageHeader title={t("pageTitle")} /><NoEdition /></div>);
  const [categories, schemes] = await Promise.all([getCategoryTree(edition.id), listSchemeOptions(edition.id)]);
  return (
    <div>
      <PageHeader title={t("pageTitle")} description={t("pageDescription", { year: edition.year })} crumbs={[{ label: String(edition.year), href: "/setup/edition" }, { label: t("pageTitle") }]} />
      <CategoriesBoard editionId={edition.id} categories={categories} schemes={schemes} locale={locale} threshold={edition.formatThreshold} />
    </div>
  );
}
