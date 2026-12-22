"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CalendarRange, Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { CurrentEditionCard, EditionsList } from "@/components/setup/edition-overview";
import { StaffPage, type Editions } from "@/components/setup/staff-page";

function Overview({ editions, edition }: Omit<Editions, "role">) {
  const t = useTranslations("setup.edition");
  const locale = useLocale();
  const wanted = useSearchParams().get("edition");
  const selected = editions.find((e) => e.id === wanted) ?? edition ?? editions[0] ?? null;

  const newButton = (
    <Button asChild size="lg"><Link href="/setup/edition/new"><Plus /> {t("new")}</Link></Button>
  );

  return (
    <div className="mac-page mx-auto max-w-5xl">
      <PageHeader title={t("title")} description={t("description")} actions={selected ? newButton : undefined} />
      {!selected ? (
        <EmptyState icon={<CalendarRange />} title={t("emptyTitle")} description={t("emptyDesc")} actions={newButton} />
      ) : (
        <div className="space-y-8">
          <CurrentEditionCard key={selected.id} edition={selected} locale={locale} />
          <section aria-labelledby="all-editions" className="space-y-3">
            <h2 id="all-editions" className="text-sm font-semibold uppercase tracking-wide text-muted">{t("all")}</h2>
            <EditionsList editions={editions} currentId={selected.id} locale={locale} />
          </section>
          <p className="text-sm text-muted">{t("next")}</p>
        </div>
      )}
    </div>
  );
}

export default function EditionPage() {
  return (
    <StaffPage need="setup.manage">
      {(data) => <Suspense><Overview {...data} /></Suspense>}
    </StaffPage>
  );
}
