import { Gavel } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { JudgesManager } from "@/components/judges/judges-manager";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { defaultCodeWindow, getJudgesData } from "@/server/queries/judges";

export default async function JudgesPage() {
  const [user, t, edition] = await Promise.all([requireUser(), getTranslations("judges"), currentEdition()]);
  if (!can(user, "judges.manage")) return <EmptyState icon={<Gavel />} title={t("noAccess")} />;
  if (!edition) return <EmptyState icon={<Gavel />} title={t("noEdition")} description={t("noEditionDesc")} />;
  const { judges, rounds } = await getJudgesData(edition.id);
  const codeWindow = defaultCodeWindow(edition.startDate, process.env.TZ_EVENT ?? "Asia/Colombo");
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <JudgesManager judges={judges} rounds={rounds} codeWindow={codeWindow} canManage />
    </>
  );
}
