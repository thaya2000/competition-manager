import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SchemeEditor } from "@/components/schemes/editor";
import { requireUser } from "@/lib/auth/session";
import { assertCan } from "@/lib/auth/permissions";
import { getScheme } from "@/server/queries/schemes";

export default async function SchemePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  assertCan(user, "setup.manage");
  const { id } = await params;
  const [t, scheme] = await Promise.all([getTranslations("schemes"), getScheme(id)]);
  if (!scheme) notFound();
  return (
    <>
      <PageHeader title={scheme.name} crumbs={[{ label: t("crumbSetup") }, { label: t("title"), href: "/setup/schemes" }, { label: scheme.name }]} />
      {/* key resets editor state after a save redirects to a new version */}
      <SchemeEditor key={scheme.id} schemeId={scheme.id} initial={{ name: scheme.name, nameTa: scheme.nameTa, criteria: scheme.criteria }} usage={scheme.usage} />
    </>
  );
}
