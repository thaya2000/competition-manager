import { ChevronRight, Swords } from "lucide-react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { NextHint } from "@/components/planning/next-hint";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Pill, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { getRoundRows } from "@/server/queries/planning";

export default async function RoundsPage() {
  const [user, locale, t, fmt, edition] = await Promise.all([requireUser(), getLocale(), getTranslations("planning"), getFormatter(), currentEdition()]);
  if (!can(user, "planning.manage")) return <EmptyState icon={<Swords />} title={t("noAccess")} />;
  if (!edition) return <EmptyState icon={<Swords />} title={t("noEdition")} description={t("noEditionDesc")} />;
  const rows = await getRoundRows(edition.id, locale);

  return (
    <>
      <PageHeader title={t("rounds.title")} description={t("rounds.description")} actions={<Button asChild variant="secondary"><Link href="/competition/planning">{t("rounds.toCounts")}</Link></Button>} />
      {rows.length === 0 ? (
        <EmptyState
          icon={<Swords />}
          title={t("rounds.emptyTitle")}
          description={t("rounds.emptyDesc")}
          actions={<Button asChild><Link href="/competition/planning">{t("rounds.emptyAction")}</Link></Button>}
        />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-[12px] border border-border bg-card shadow-sm">
          {rows.map((r) => (
            <li key={r.id}>
              <Link
                href={`/competition/planning/${r.competitionId}`}
                className="press flex min-h-16 items-center gap-3 px-4 py-3 [@media(hover:hover)]:hover:bg-primary-soft sm:px-5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">
                    {r.competitionName} <span className="text-muted">· {r.stage === "SINGLE" ? t("rounds.single") : r.stage === "FINAL" ? t("rounds.final") : t("planner.heatName", { letter: r.label.replace(/^Heat\s+/, "") })}</span>
                  </span>
                  <span className="block break-words text-sm text-muted">
                    {r.categoryName} · <span className="nums">{t("rounds.seats", { count: r.seatCount })}</span>
                    {r.roomName ? ` · ${r.roomName}` : ""}
                    {r.scheduledAt ? ` · ${fmt.dateTime(r.scheduledAt, { dateStyle: "medium", timeStyle: "short" })}` : ""}
                  </span>
                </span>
                {r.needsReview && <Pill tone="warning">{t("rounds.needsReview")}</Pill>}
                <StatusBadge status={r.status} />
                <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <NextHint href="/competition/seating" label={t("rounds.next")} />
    </>
  );
}
