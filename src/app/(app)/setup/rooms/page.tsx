"use client";

import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { NoEdition } from "@/components/setup/no-edition";
import { RoomsManager } from "@/components/setup/rooms-manager";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import type { EditionRow, RoomRow } from "@/lib/api/setup-types";

function Rooms({ edition }: { edition: EditionRow }) {
  const t = useTranslations("setup.rooms");
  const rooms = useApi<{ items: RoomRow[] }>(`/api/setup/list-rooms?editionId=${edition.id}`);
  return (
    <div>
      <PageHeader title={t("title")} description={t("description", { year: edition.year })} crumbs={[{ label: String(edition.year), href: "/setup/edition" }, { label: t("title") }]} />
      <Loaded query={rooms}>{(r) => <RoomsManager key={edition.id} editionId={edition.id} rooms={r?.items ?? []} />}</Loaded>
    </div>
  );
}

export default function RoomsPage() {
  const t = useTranslations("setup.rooms");
  return (
    <StaffPage need="setup.manage">
      {({ edition }) => (edition ? <Rooms edition={edition} /> : <div><PageHeader title={t("title")} /><NoEdition /></div>)}
    </StaffPage>
  );
}
