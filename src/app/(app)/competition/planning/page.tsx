"use client";

import { ArrowRight, Download, Layers, Users } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CountsMatrixView, FormatTag } from "@/components/planning/counts-matrix";
import { PageHeader } from "@/components/page-header";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import type { CountsMatrix } from "@/lib/api/planning-types";

function Counts({ m }: { m: CountsMatrix }) {
  const t = useTranslations("planning");
  const chip = (icon: React.ReactNode, value: number, label: string) => (
    <span className="flex min-h-11 items-center gap-2 rounded-full border border-border/60 bg-card pl-1.5 pr-4 shadow-[var(--shadow-md)]">
      <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-gradient-to-br from-[#6d75f6] to-[#4338ca] text-white [&>svg]:size-4">{icon}</span>
      <span className="nums text-lg font-bold">{value}</span>
      <span className="text-sm text-muted">{label}</span>
    </span>
  );
  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col [&>header]:mb-3 [&>header]:shrink-0">
      <PageHeader
        title={t("counts.title")}
        description={`${t("counts.description", { threshold: m.threshold })} ${t("counts.legend", { threshold: m.threshold })}`}
        actions={
          m.rows.length > 0 && (
            <>
              {chip(<Users />, m.grandTotal, t("counts.participations"))}
              {chip(<Layers />, m.columns.length, t("counts.competitions"))}
              {m.grandTotal > 0 && (
                <Button asChild variant="secondary" className="min-h-11 rounded-full px-4">
                  <a href="/api/export/counts" download>
                    <Download aria-hidden /> {t("counts.export")}
                  </a>
                </Button>
              )}
            </>
          )
        }
      />
      {m.rows.length === 0 ? (
        <EmptyState
          icon={<Layers />}
          title={t("counts.emptyTitle")}
          description={t("counts.emptyDesc")}
          actions={<Button asChild><Link href="/setup/categories">{t("counts.emptyAction")}</Link></Button>}
        />
      ) : (
        <div className="mac-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
          {m.grandTotal === 0 && <p className="rounded-[12px] border border-dashed border-border px-5 py-3 text-sm text-muted">{t("counts.noEntries")}</p>}
          <CountsMatrixView m={m} />
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 pb-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
              <span className="flex items-center gap-1.5"><FormatTag format="HEATS_FINAL" chosen={false}>{t("counts.keySuggested")}</FormatTag></span>
              <span className="flex items-center gap-1.5"><FormatTag format="HEATS_FINAL" chosen>{t("counts.keyChosen")}</FormatTag></span>
              <span className="flex items-center gap-1.5"><span aria-hidden className="h-3 w-10 rounded-full bg-gradient-to-r from-primary-soft to-primary/50" />{t("counts.keyDarker")}</span>
            </div>
            <Button asChild className="min-h-11 rounded-full bg-gradient-to-br from-[#6d75f6] to-[#4338ca] px-5 text-white shadow-[0_10px_22px_-8px_rgb(67_56_202/0.7)]">
              <Link href="/competition/rounds">{t("counts.next")}<ArrowRight aria-hidden /></Link>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Load({ editionId }: { editionId: string }) {
  return <Loaded query={useApi<CountsMatrix>(`/api/planning/get-counts-matrix?editionId=${editionId}`)}>{(m) => <Counts m={m!} />}</Loaded>;
}

export default function CountsPage() {
  const t = useTranslations("planning");
  return (
    <StaffPage need="planning.manage">
      {({ edition }) => (edition ? <Load editionId={edition.id} /> : <EmptyState icon={<Layers />} title={t("noEdition")} description={t("noEditionDesc")} />)}
    </StaffPage>
  );
}
