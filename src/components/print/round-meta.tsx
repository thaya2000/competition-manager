import { useTimeZone } from "next-intl";
import type { DocT } from "@/lib/pdf/i18n";
import { formatDateTime } from "@/lib/pdf/i18n";
import type { PrintRound } from "@/lib/api/planning-types";
import { MetaItem } from "./doc-header";

/** Category / competition / round / room / time block used by mark sheets, attendance and door lists. */
export function RoundMeta({ round, t, locale, extra, blank }: { round: PrintRound; t: DocT; locale: "en" | "ta"; extra?: React.ReactNode; blank?: boolean }) {
  const when = formatDateTime(round.scheduledAt, locale, useTimeZone());
  const line = <span className="pr-fill" />;
  return (
    <dl className="pr-meta">
      <MetaItem label={t("category")}>{blank ? line : round.category}</MetaItem>
      <MetaItem label={t("competition")} wide>{blank ? line : round.competition}</MetaItem>
      <MetaItem label={t("round")}>{blank ? line : <>{round.roundLabel}{round.roundLabel === t(`stage.${round.stage}`) ? "" : `, ${t(`stage.${round.stage}`)}`}</>}</MetaItem>
      <MetaItem label={t("room")}>{blank ? line : (round.room ?? t("toBeAnnounced"))}</MetaItem>
      <MetaItem label={t("time")}>{blank ? line : (when ?? t("toBeAnnounced"))}</MetaItem>
      {extra}
    </dl>
  );
}
