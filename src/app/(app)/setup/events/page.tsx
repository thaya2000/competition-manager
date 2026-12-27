"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { EventsBoard } from "@/components/setup/events-board";
import { NoEdition } from "@/components/setup/no-edition";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import type { CategoryNode, EditionRow, SchemeOption } from "@/lib/api/setup-types";

function Board({ edition }: { edition: EditionRow }) {
  const t = useTranslations("setup.competitions");
  const locale = useLocale();
  const initialId = useSearchParams().get("category");
  const tree = useApi<{ items: CategoryNode[] }>(`/api/setup/get-category-tree?editionId=${edition.id}`);
  const schemes = useApi<{ items: SchemeOption[] }>(`/api/setup/list-scheme-options?editionId=${edition.id}`);
  return (
    <div>
      <PageHeader title={t("pageTitle")} description={t("pageDescription", { year: edition.year })} crumbs={[{ label: String(edition.year), href: "/setup/edition" }, { label: t("pageTitle") }]} />
      <Loaded query={tree}>
        {(c) => (
          <Loaded query={schemes}>
            {(s) => <EventsBoard key={edition.id} editionId={edition.id} categories={c?.items ?? []} schemes={s?.items ?? []} locale={locale} threshold={edition.formatThreshold} initialId={initialId} />}
          </Loaded>
        )}
      </Loaded>
    </div>
  );
}

export default function EventsPage() {
  const t = useTranslations("setup.competitions");
  return (
    <Suspense>
      <StaffPage need="setup.manage">
        {({ edition }) => (edition ? <Board edition={edition} /> : <div><PageHeader title={t("pageTitle")} /><NoEdition /></div>)}
      </StaffPage>
    </Suspense>
  );
}
