import { useTimeZone } from "next-intl";
import type { DocT } from "@/lib/pdf/i18n";
import { formatDateTime } from "@/lib/pdf/i18n";
import type { PrintRound } from "@/lib/api/planning-types";
import { MetaItem } from "./doc-header";

/** Category / competition / round / room / time block used by mark sheets, attendance and door lists. */
export function RoundMeta({ round, t, locale, extra }: { round: PrintRound; t: DocT; locale: "en" | "ta"; extra?: React.ReactNode }) {
  const when = formatDateTime(round.scheduledAt, locale, useTimeZone());
  return (
    <dl className="pr-meta">
      <MetaItem label={t("category")}>{round.category}</MetaItem>
      <MetaItem label={t("competition")} wide>{round.competition}</MetaItem>
      <MetaItem label={t("round")}>{round.roundLabel} · {t(`stage.${round.stage}`)}</MetaItem>
      <MetaItem label={t("room")}>{round.room ?? t("toBeAnnounced")}</MetaItem>
      <MetaItem label={t("time")}>{when ?? t("toBeAnnounced")}</MetaItem>
      {extra}
    </dl>
  );
}
