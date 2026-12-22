"use client";

import { Gavel } from "lucide-react";
import { useTimeZone, useTranslations } from "next-intl";
import { JudgesManager } from "@/components/judges/judges-manager";
import { PageHeader } from "@/components/page-header";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { EmptyState } from "@/components/states";
import { defaultCodeWindow, type JudgeView, type RoundJudgeSetup } from "@/lib/api/judges";
import type { EditionRow } from "@/lib/api/setup-types";

function Judges({ edition }: { edition: EditionRow }) {
  const t = useTranslations("judges");
  const tz = useTimeZone() ?? "Asia/Colombo";
  const data = useApi<{ judges: JudgeView[]; rounds: RoundJudgeSetup[] }>(`/api/judges/get-judges-data?editionId=${edition.id}`);
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <Loaded query={data}>{(d) => <JudgesManager judges={d!.judges} rounds={d!.rounds} codeWindow={defaultCodeWindow(edition.startDate, tz)} canManage />}</Loaded>
    </>
  );
}

export default function JudgesPage() {
  const t = useTranslations("judges");
  return (
    <StaffPage need="judges.manage">
      {({ edition }) => (edition ? <Judges edition={edition} /> : <EmptyState icon={<Gavel />} title={t("noEdition")} description={t("noEditionDesc")} />)}
    </StaffPage>
  );
}
