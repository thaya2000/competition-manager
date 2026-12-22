"use client";

import { ChevronRight, Swords } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { NextHint } from "@/components/planning/next-hint";
import { PageHeader } from "@/components/page-header";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { EmptyState } from "@/components/states";
import { Pill, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import type { RoundRow } from "@/lib/api/planning-types";

function Rounds({ rows }: { rows: RoundRow[] }) {
  const t = useTranslations("planning");
  const fmt = useFormatter();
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
                href={`/competition/planning/competition?id=${r.competitionId}`}
                className="press flex min-h-16 items-center gap-3 px-4 py-3 [@media(hover:hover)]:hover:bg-primary-soft sm:px-5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">
                    {r.competitionName} <span className="text-muted">· {r.label}</span>
                  </span>
                  <span className="block break-words text-sm text-muted">
                    {r.categoryName} · <span className="nums">{t("rounds.seats", { count: r.seatCount })}</span>
                    {r.roomName ? ` · ${r.roomName}` : ""}
                    {r.scheduledAt ? ` · ${fmt.dateTime(new Date(r.scheduledAt), { dateStyle: "medium", timeStyle: "short" })}` : ""}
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

function Load({ editionId }: { editionId: string }) {
  return <Loaded query={useApi<{ items: RoundRow[] }>(`/api/planning/get-round-rows?editionId=${editionId}`)}>{(d) => <Rounds rows={d!.items} />}</Loaded>;
}

export default function RoundsPage() {
  const t = useTranslations("planning");
  return (
    <StaffPage need="planning.manage">
      {({ edition }) => (edition ? <Load editionId={edition.id} /> : <EmptyState icon={<Swords />} title={t("noEdition")} description={t("noEditionDesc")} />)}
    </StaffPage>
  );
}
