"use client";

import { Swords } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { RoundsBoard } from "@/components/planning/rounds-board";
import { PageHeader } from "@/components/page-header";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import type { RoundRow } from "@/lib/api/planning-types";

function Rounds({ rows }: { rows: RoundRow[] }) {
  const t = useTranslations("planning");
  return (
    <>
      <PageHeader title={t("rounds.title")} description={t("rounds.description")} actions={<Button asChild variant="secondary" className="min-h-11 rounded-full px-4"><Link href="/competition/planning">{t("rounds.toCounts")}</Link></Button>} />
      {rows.length === 0 ? (
        <EmptyState
          icon={<Swords />}
          title={t("rounds.emptyTitle")}
          description={t("rounds.emptyDesc")}
          actions={<Button asChild><Link href="/competition/planning">{t("rounds.emptyAction")}</Link></Button>}
        />
      ) : <RoundsBoard rows={rows} />}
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
