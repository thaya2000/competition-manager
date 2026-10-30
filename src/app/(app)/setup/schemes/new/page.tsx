import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SchemeEditor } from "@/components/schemes/editor";
import { requireUser } from "@/lib/auth/session";
import { assertCan } from "@/lib/auth/permissions";

export default async function NewSchemePage() {
  const user = await requireUser();
  assertCan(user, "setup.manage");
  const t = await getTranslations("schemes");
  return (
    <>
      <PageHeader title={t("newTitle")} crumbs={[{ label: t("crumbSetup") }, { label: t("title"), href: "/setup/schemes" }, { label: t("new") }]} />
      <SchemeEditor
        initial={{ name: "", nameTa: "", criteria: [{ name: "", nameTa: "", description: "", maxMarks: 10, step: 0.5 }] }}
        usage={{ competitions: 0, lockedCompetitions: 0, lockedRounds: 0 }}
      />
    </>
  );
}
