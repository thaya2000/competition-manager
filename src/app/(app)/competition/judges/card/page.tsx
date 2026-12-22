"use client";

import { editionLabel } from "@/domain/editionLabel";
import { Gavel } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { JudgeCardView } from "@/components/judges/judge-card-view";
import { PageHeader } from "@/components/page-header";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { EmptyState } from "@/components/states";
import type { JudgeCard } from "@/lib/api/judges";
import type { EditionRow } from "@/lib/api/setup-types";
import { localized } from "@/lib/i18n/localized";
import { withQueryId } from "@/components/with-query-id";

function Card({ edition, judgeId }: { edition: EditionRow; judgeId: string }) {
  const t = useTranslations("judges");
  const locale = useLocale();
  const query = useApi<JudgeCard>(`/api/judges/get-judge-card-data?editionId=${edition.id}&judgeId=${encodeURIComponent(judgeId)}`);
  return (
    <Loaded query={query}>
      {(judge) =>
        judge ? (
          <>
            <div className="print:hidden">
              <PageHeader title={t("card.title")} crumbs={[{ label: t("title"), href: "/competition/judges" }, { label: judge.name }]} />
            </div>
            <JudgeCardView judge={judge} edition={editionLabel(edition.year, localized(locale, edition.name, edition.nameTa))} />
          </>
        ) : (
          <EmptyState icon={<Gavel />} title={t("card.notFound")} />
        )
      }
    </Loaded>
  );
}

function JudgeCardPage({ id: judgeId }: { id: string }) {
  const t = useTranslations("judges");
  return (
    <StaffPage need="judges.manage">
      {({ edition }) => (edition ? <Card edition={edition} judgeId={judgeId} /> : <EmptyState icon={<Gavel />} title={t("noEdition")} description={t("noEditionDesc")} />)}
    </StaffPage>
  );
}

export default withQueryId(JudgeCardPage);
