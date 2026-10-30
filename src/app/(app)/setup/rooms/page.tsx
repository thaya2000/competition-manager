import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { NoEdition } from "@/components/setup/no-edition";
import { RoomsManager } from "@/components/setup/rooms-manager";
import { currentEdition } from "@/lib/edition";
import { listRooms, requireSetupUser } from "@/server/queries/setup";

export default async function RoomsPage() {
  await requireSetupUser();
  const [t, edition] = await Promise.all([getTranslations("setup.rooms"), currentEdition()]);
  if (!edition) return (<div><PageHeader title={t("title")} /><NoEdition /></div>);
  const rooms = await listRooms(edition.id);
  return (
    <div>
      <PageHeader title={t("title")} description={t("description", { year: edition.year })} crumbs={[{ label: String(edition.year), href: "/setup/edition" }, { label: t("title") }]} />
      <RoomsManager editionId={edition.id} rooms={rooms} />
    </div>
  );
}
