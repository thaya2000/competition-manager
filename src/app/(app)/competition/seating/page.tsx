"use client";

import { Armchair } from "lucide-react";
import { useTranslations } from "next-intl";
import { SeatingBoard } from "@/components/seating/seating-board";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { EmptyState } from "@/components/states";
import type { SeatingRoom, SeatingRound } from "@/lib/api/planning-types";

function Seating({ editionId }: { editionId: string }) {
  const t = useTranslations("seating");
  const data = useApi<{ rounds: SeatingRound[]; rooms: SeatingRoom[]; timeZone: string }>(`/api/seating/get-seating-data?editionId=${editionId}`);
  return (
    <>
      <Loaded query={data}>{(d) => <SeatingBoard rounds={d!.rounds} rooms={d!.rooms} tz={d!.timeZone} />}</Loaded>
    </>
  );
}

export default function SeatingPage() {
  const t = useTranslations("seating");
  return (
    <StaffPage need="planning.manage">
      {({ edition }) => (edition ? <Seating editionId={edition.id} /> : <EmptyState icon={<Armchair />} title={t("noEdition")} description={t("noEditionDesc")} />)}
    </StaffPage>
  );
}
