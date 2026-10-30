import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ListChecks, Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { SchemeList } from "@/components/schemes/scheme-list";
import { requireUser } from "@/lib/auth/session";
import { assertCan } from "@/lib/auth/permissions";
import { currentEdition } from "@/lib/edition";
import { listSchemes } from "@/server/queries/schemes";

export default async function SchemesPage() {
  const user = await requireUser();
  assertCan(user, "setup.manage");
  const t = await getTranslations("schemes");
  const edition = await currentEdition();
  const items = edition ? await listSchemes(edition.id) : [];
  const create = (
    <Button asChild size="lg"><Link href="/setup/schemes/new"><Plus aria-hidden />{t("new")}</Link></Button>
  );

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} crumbs={[{ label: t("crumbSetup") }, { label: t("title") }]} actions={edition ? create : undefined} />
      {!edition ? (
        <EmptyState icon={<ListChecks />} title={t("noEdition.title")} description={t("noEdition.description")} />
      ) : items.length === 0 ? (
        <EmptyState icon={<ListChecks />} title={t("empty.title")} description={t("empty.description")} actions={create} />
      ) : (
        <SchemeList items={items} />
      )}
    </>
  );
}
