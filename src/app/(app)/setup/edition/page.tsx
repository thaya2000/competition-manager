import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CalendarRange, Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { CurrentEditionCard, EditionsList, type EditionView } from "@/components/setup/edition-overview";
import { currentEdition } from "@/lib/edition";
import { listEditions, requireSetupUser, type EditionRow } from "@/server/queries/setup";

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const view = ({ startDate, endDate, createdAt: _c, updatedAt: _u, ...rest }: EditionRow): EditionView => {
  void _c;
  void _u;
  return { ...rest, startDate: ymd(startDate), endDate: ymd(endDate) };
};

export default async function EditionPage({ searchParams }: { searchParams: Promise<{ edition?: string }> }) {
  await requireSetupUser();
  const [t, locale, sp, editions, fallback] = await Promise.all([getTranslations("setup.edition"), getLocale(), searchParams, listEditions(), currentEdition()]);
  const views = editions.map(view);
  const selected = views.find((e) => e.id === sp.edition) ?? views.find((e) => e.id === fallback?.id) ?? views[0] ?? null;

  const newButton = (
    <Button asChild size="lg"><Link href="/setup/edition/new"><Plus /> {t("new")}</Link></Button>
  );

  return (
    <div>
      <PageHeader title={t("title")} description={t("description")} actions={selected ? newButton : undefined} />
      {!selected ? (
        <EmptyState icon={<CalendarRange />} title={t("emptyTitle")} description={t("emptyDesc")} actions={newButton} />
      ) : (
        <div className="space-y-8">
          <CurrentEditionCard key={selected.id} edition={selected} locale={locale} />
          <section aria-labelledby="all-editions" className="space-y-3">
            <h2 id="all-editions" className="text-sm font-semibold uppercase tracking-wide text-muted">{t("all")}</h2>
            <EditionsList editions={views} currentId={selected.id} locale={locale} />
          </section>
          <p className="text-sm text-muted">{t("next")}</p>
        </div>
      )}
    </div>
  );
}
