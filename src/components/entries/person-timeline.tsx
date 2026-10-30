import { getLocale, getTranslations } from "next-intl/server";
import { Award, ScrollText } from "lucide-react";
import { Card } from "@/components/ui/card";
import { MedalBadge, Pill } from "@/components/status-badge";
import { localized } from "@/lib/i18n/localized";
import type { PersonProfile } from "@/server/queries/people";

/** Entries by year: category, competitions, results, awards, certificates. */
export async function PersonTimeline({ entries }: { entries: PersonProfile["entries"] }) {
  const t = await getTranslations("entries.profile");
  const ts = await getTranslations("common.status");
  const locale = await getLocale();

  return (
    <ol className="space-y-4">
      {entries.map((e) => (
        <li key={e.id}>
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="nums text-lg font-semibold">{e.edition.year}</h3>
              <span className="text-sm text-muted">{localized(locale, e.edition.name, e.edition.nameTa)}</span>
              <Pill tone={e.status === "WITHDRAWN" ? "danger" : "success"} className="ml-auto">{ts(e.status)}</Pill>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div><dt className="text-xs text-muted">{t("index")}</dt><dd className="nums font-medium">{e.indexNumber}</dd></div>
              <div><dt className="text-xs text-muted">{t("school")}</dt><dd className="break-words font-medium">{e.school}</dd></div>
              <div><dt className="text-xs text-muted">{t("grade")}</dt><dd className="nums font-medium">{e.grade}</dd></div>
              <div><dt className="text-xs text-muted">{t("category")}</dt><dd className="font-medium">{e.category.code} · {localized(locale, e.category.name, e.category.nameTa)}</dd></div>
            </dl>
            <ul className="mt-4 divide-y divide-border rounded-[10px] border border-border">
              {e.competitions.map((c) => {
                const certs = e.certificates.filter((x) => x.participationId === c.id);
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
                    <span className={c.withdrawn ? "min-w-0 flex-1 text-muted line-through" : "min-w-0 flex-1 font-medium"}>
                      {localized(locale, c.competition.name, c.competition.nameTa)}
                      {c.withdrawn && <span className="ml-2 text-xs no-underline">({t("withdrawnComp")})</span>}
                    </span>
                    {c.place ? (
                      <span className="inline-flex items-center gap-2 text-accent"><MedalBadge place={c.place} className="size-7 text-xs" /><Award className="size-4" aria-hidden />{t("place", { place: c.place })}</span>
                    ) : c.result ? (
                      <span className="nums text-muted">{c.result.rank ? t("result", { round: c.result.round, rank: c.result.rank, average: c.result.average.toFixed(2) }) : t("resultNoRank", { round: c.result.round, average: c.result.average.toFixed(2) })}</span>
                    ) : (
                      <span className="text-muted">{t("noResult")}</span>
                    )}
                    {certs.map((x) => <span key={x.id} className="nums inline-flex items-center gap-1 text-xs text-muted"><ScrollText className="size-3.5" aria-hidden />{x.serial}</span>)}
                  </li>
                );
              })}
            </ul>
            {e.certificates.some((x) => !x.participationId) && (
              <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                <ScrollText className="size-3.5" aria-hidden />{t("certificates")}:
                {e.certificates.filter((x) => !x.participationId).map((x) => <span key={x.id} className="nums">{x.serial}</span>)}
              </p>
            )}
          </Card>
        </li>
      ))}
    </ol>
  );
}
