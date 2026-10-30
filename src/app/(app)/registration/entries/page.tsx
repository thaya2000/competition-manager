import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ClipboardList, Download, FileUp, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { EntriesFilters } from "@/components/entries/entries-filters";
import { EntriesTable, type EntryListRow } from "@/components/entries/entries-table";
import { Pager } from "@/components/entries/pager";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { localized } from "@/lib/i18n/localized";
import { entryFilterOptions, listEntries, parseEntryFilters } from "@/server/queries/entries";

export default async function EntriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const t = await getTranslations("entries");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const edition = await currentEdition();

  if (!edition) {
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState icon={<ClipboardList />} title={t("noEdition")} description={t("noEditionDesc")} />
      </>
    );
  }

  const filters = parseEntryFilters(await searchParams);
  const { page: _page, ...rest } = filters;
  void _page;
  const params = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, String(v)]));
  const exportQs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  const filtered = Object.values(params).some(Boolean);

  const actions = (
    <>
      <Button variant="secondary" asChild className="min-h-11"><a href={`/api/export/entries?format=xlsx${exportQs ? `&${exportQs}` : ""}`}><Download aria-hidden />{t("export.xlsx")}</a></Button>
      <Button variant="secondary" asChild className="min-h-11"><a href={`/api/export/entries?format=csv${exportQs ? `&${exportQs}` : ""}`}><Download aria-hidden />{t("export.csv")}</a></Button>
      <Button asChild className="min-h-11"><Link href="/registration/register"><UserPlus aria-hidden />{t("register")}</Link></Button>
    </>
  );

  let data: Awaited<ReturnType<typeof listEntries>>;
  let options: Awaited<ReturnType<typeof entryFilterOptions>>;
  try {
    [data, options] = await Promise.all([listEntries(edition.id, filters), entryFilterOptions(edition.id)]);
  } catch {
    return (
      <>
        <PageHeader title={t("title")} />
        <ErrorState title={t("error.title")} description={t("error.desc")} action={<Button asChild><Link href="/registration/entries">{tc("tryAgain")}</Link></Button>} />
      </>
    );
  }

  const rows: EntryListRow[] = data.rows.map((e) => ({
    id: e.id,
    indexNumber: e.indexNumber,
    name: `${e.person.firstName} ${e.person.lastName}`,
    nameAlt: e.person.firstNameTa || e.person.lastNameTa ? `${e.person.firstNameTa ?? ""} ${e.person.lastNameTa ?? ""}`.trim() : null,
    category: `${e.ageCategory.code} · ${localized(locale, e.ageCategory.name, e.ageCategory.nameTa)}`,
    school: e.school,
    grade: e.grade,
    competitions: [...e.participations].sort((a, b) => a.competition.sortOrder - b.competition.sortOrder).map((p) => localized(locale, p.competition.name, p.competition.nameTa)),
    status: e.status,
  }));

  return (
    <>
      <PageHeader title={t("title")} description={`${edition.year} · ${t("count", { count: data.total })}`} actions={actions} />
      <EntriesFilters options={options} />
      {rows.length === 0 ? (
        filtered ? (
          <EmptyState icon={<ClipboardList />} title={t("empty.filteredTitle")} description={t("empty.filteredDesc")} actions={<Button asChild variant="secondary"><Link href="/registration/entries">{t("filters.clear")}</Link></Button>} />
        ) : (
          <EmptyState
            icon={<ClipboardList />}
            title={t("empty.title")}
            description={t("empty.desc")}
            actions={<>
              <Button asChild><Link href="/registration/register"><UserPlus aria-hidden />{t("register")}</Link></Button>
              <Button asChild variant="secondary"><Link href="/registration/import"><FileUp aria-hidden />{t("empty.import")}</Link></Button>
            </>}
          />
        )
      ) : (
        <>
          <EntriesTable rows={rows} canOrganize={can(user, "planning.manage")} />
          <Pager page={filters.page} pageCount={data.pageCount} params={params} base="/registration/entries" />
          <p className="mt-4 text-xs text-muted">{t("export_hint")}</p>
        </>
      )}
    </>
  );
}
