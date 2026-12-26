"use client";

import { CalendarClock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { EmptyState } from "@/components/states";
import { TimetableBoard } from "@/components/timetable/board";
import type { EditionRow } from "@/lib/api/setup-types";
import type { Timetable } from "@/lib/api/timetable";

function Load({ edition }: { edition: EditionRow }) {
  const locale = useLocale();
  const path = `/api/timetable/get?editionId=${edition.id}&locale=${locale}`;
  const query = useApi<Timetable>(path);
  return <Loaded query={query}>{(data) => <TimetableBoard data={data!} queryKey={path} editionId={edition.id} eventDates={{ from: edition.startDate, to: edition.endDate }} />}</Loaded>;
}

export default function TimetablePage() {
  const t = useTranslations("timetable");
  return (
    <StaffPage need="planning.manage">
      {({ edition }) => (
        edition ? <Load edition={edition} /> : (
          <>
            <PageHeader title={t("title")} />
            <EmptyState icon={<CalendarClock />} title={t("noEdition")} />
          </>
        )
      )}
    </StaffPage>
  );
}
