import { getTranslations } from "next-intl/server";
import { ScrollText } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { TemplateList } from "@/components/certificates/template-list";
import { assertCan } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { listTemplates } from "@/server/queries/certificates";

export default async function TemplatesPage() {
  const user = await requireUser();
  assertCan(user, "certificates.manage");
  const [t, edition] = await Promise.all([getTranslations("certificates"), currentEdition()]);
  const header = <PageHeader title={t("templates.title")} description={t("templates.subtitle")} />;
  if (!edition) return <>{header}<EmptyState icon={<ScrollText />} title={t("noEdition")} description={t("noEditionDesc")} /></>;
  const templates = await listTemplates(edition.id);
  return (
    <>
      {header}
      <TemplateList templates={templates.map((x) => ({ id: x.id, name: x.name, kind: x.kind, locale: x.locale, isDefault: x.isDefault, used: x._count.certificates }))} />
    </>
  );
}
