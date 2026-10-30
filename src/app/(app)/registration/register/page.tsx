import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Layers } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { RegisterForm } from "@/components/register/register-form";
import { requireUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { currentEdition } from "@/lib/edition";
import { localized } from "@/lib/i18n/localized";
import { getPersonMatch } from "@/server/queries/people-search";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ person?: string }> }) {
  const user = await requireUser();
  const t = await getTranslations("register");
  const locale = await getLocale();
  const { person: personId } = await searchParams;
  const edition = await currentEdition();
  const header = (
    <PageHeader
      title={t("title")}
      description={edition ? t("description", { edition: localized(locale, edition.name, edition.nameTa) }) : undefined}
    />
  );

  if (!can(user, "registration.write")) {
    return (
      <>
        {header}
        <EmptyState icon={<Layers />} title={t("noAccess.title")} description={t("noAccess.body")} />
      </>
    );
  }
  if (!edition) {
    return (
      <>
        {header}
        <EmptyState
          icon={<Layers />}
          title={t("noEdition.title")}
          description={t("noEdition.body")}
          actions={<Button asChild><Link href="/setup/edition">{t("noEdition.action")}</Link></Button>}
        />
      </>
    );
  }
  if (edition.status === "ARCHIVED") {
    return (
      <>
        {header}
        <EmptyState icon={<Layers />} title={t("archived.title")} description={t("archived.body")} />
      </>
    );
  }

  const categories = await db.ageCategory.findMany({
    where: { editionId: edition.id },
    orderBy: { sortOrder: "asc" },
    include: { competitions: { orderBy: { sortOrder: "asc" }, select: { id: true, code: true, name: true, nameTa: true } } },
  });
  if (categories.length === 0) {
    return (
      <>
        {header}
        <EmptyState
          icon={<Layers />}
          title={t("noCategories.title")}
          description={t("noCategories.body")}
          actions={<Button asChild><Link href="/setup/categories">{t("noCategories.action")}</Link></Button>}
        />
      </>
    );
  }

  const initialPerson = personId ? await getPersonMatch(personId, edition.id) : null;
  return (
    <>
      {header}
      <RegisterForm
        key={initialPerson?.id ?? "new"}
        initialPerson={initialPerson}
        categories={categories.map((c) => ({ id: c.id, code: c.code, name: c.name, nameTa: c.nameTa, competitions: c.competitions }))}
      />
    </>
  );
}
