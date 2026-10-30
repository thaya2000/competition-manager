import { Armchair } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SeatingBoard } from "@/components/seating/seating-board";
import { EmptyState } from "@/components/states";
import { DEFAULT_ROUND_MINUTES } from "@/domain/seating";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { getSeatingData } from "@/server/queries/seating";

export default async function SeatingPage() {
  const [user, t, edition] = await Promise.all([requireUser(), getTranslations("seating"), currentEdition()]);
  if (!can(user, "planning.manage")) return <EmptyState icon={<Armchair />} title={t("noAccess")} />;
  if (!edition) return <EmptyState icon={<Armchair />} title={t("noEdition")} description={t("noEditionDesc")} />;
  const { rounds, rooms } = await getSeatingData(edition.id);
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <SeatingBoard rounds={rounds} rooms={rooms} tz={process.env.TZ_EVENT ?? "Asia/Colombo"} defaultSlotMinutes={DEFAULT_ROUND_MINUTES} />
    </>
  );
}
