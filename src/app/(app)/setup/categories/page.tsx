"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale, useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { CategoriesBoard } from "@/components/setup/categories-board";
import { NoEdition } from "@/components/setup/no-edition";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import type { CategoryNode, EditionRow } from "@/lib/api/setup-types";

function Board({ edition }: { edition: EditionRow }) {
  const t = useTranslations("setup.categories");
  const locale = useLocale();
  const [adding, setAdding] = useState(false);
  const tree = useApi<{ items: CategoryNode[] }>(`/api/setup/get-category-tree?editionId=${edition.id}`);
  return (
    <div>
      <PageHeader title={t("pageTitle")} description={t("pageDescription", { year: edition.year })} crumbs={[{ label: String(edition.year), href: "/setup/edition" }, { label: t("pageTitle") }]}
        actions={!!tree.data?.items.length && (
          <Button size="lg" className="rounded-full bg-gradient-to-br from-primary to-primary/80 pl-2.5 pr-6 shadow-[var(--shadow-md)] ring-1 ring-inset ring-white/25 [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:shadow-[var(--shadow-lg)]" onClick={() => setAdding(true)}>
            <span className="inline-flex size-8 items-center justify-center rounded-full bg-white/20"><Plus /></span>
            {t("add")}
          </Button>
        )}
      />
      <Loaded query={tree}>
        {(c) => <CategoriesBoard key={edition.id} editionId={edition.id} categories={c?.items ?? []} locale={locale} adding={adding} onAdding={setAdding} />}
      </Loaded>
    </div>
  );
}

export default function CategoriesPage() {
  const t = useTranslations("setup.categories");
  return (
    <StaffPage need="setup.manage">
      {({ edition }) => (edition ? <Board edition={edition} /> : <div><PageHeader title={t("pageTitle")} /><NoEdition /></div>)}
    </StaffPage>
  );
}
