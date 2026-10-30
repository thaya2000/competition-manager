import { Gavel } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { JudgeCardView } from "@/components/judges/judge-card-view";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { localized } from "@/lib/i18n/localized";
import { getJudgeCardData } from "@/server/queries/judges";

export default async function JudgeCardPage({ params }: { params: Promise<{ judgeId: string }> }) {
  const { judgeId } = await params;
  const [user, t, locale, edition] = await Promise.all([requireUser(), getTranslations("judges"), getLocale(), currentEdition()]);
  if (!can(user, "judges.manage")) return <EmptyState icon={<Gavel />} title={t("noAccess")} />;
  if (!edition) return <EmptyState icon={<Gavel />} title={t("noEdition")} description={t("noEditionDesc")} />;
  const judge = await getJudgeCardData(edition.id, judgeId);
  if (!judge) return <EmptyState icon={<Gavel />} title={t("card.notFound")} />;
  return (
    <>
      <div className="print:hidden">
        <PageHeader title={t("card.title")} crumbs={[{ label: t("title"), href: "/competition/judges" }, { label: judge.name }]} />
      </div>
      <JudgeCardView judge={judge} edition={`${edition.year} · ${localized(locale, edition.name, edition.nameTa)}`} />
    </>
  );
}
