import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { TemplateEditor } from "@/components/certificates/template-editor";
import { assertCan } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { getTemplate } from "@/server/queries/certificates";

export default async function TemplateEditPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  assertCan(user, "certificates.manage");
  const [{ id }, t, edition] = await Promise.all([params, getTranslations("certificates.templates"), currentEdition()]);
  const tpl = edition ? await getTemplate(id, edition.id) : null;
  if (!tpl) notFound();
  return (
    <>
      <PageHeader title={tpl.name} crumbs={[{ label: t("title"), href: "/setup/templates" }, { label: tpl.name }]} />
      <TemplateEditor
        template={{ id: tpl.id, name: tpl.name, kind: tpl.kind, locale: tpl.locale === "ta" ? "ta" : "en", html: tpl.html, css: tpl.css ?? "", backgroundUrl: tpl.backgroundUrl, pageSize: tpl.pageSize, orientation: tpl.orientation }}
      />
    </>
  );
}
