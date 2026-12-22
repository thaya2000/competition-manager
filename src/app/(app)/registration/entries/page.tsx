"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ClipboardList, Download, FileUp, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { EntriesFilters } from "@/components/entries/entries-filters";
import { EntriesTable, type EntryListRow } from "@/components/entries/entries-table";
import { Pager } from "@/components/entries/pager";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { can, type Role } from "@/lib/auth/permissions";
import { localized } from "@/lib/i18n/localized";
import type { EditionRow } from "@/lib/api/setup-types";
import type { EntryItem, FilterOptions } from "@/lib/api/registration-types";

const PAGE_SIZE = 25;
const FILTERS = ["q", "category", "competition", "school", "status", "source"];

function Entries({ edition, role }: { edition: EditionRow; role: Role }) {
  const t = useTranslations("entries");
  const locale = useLocale();
  const sp = useSearchParams();
  const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
  const params = Object.fromEntries(FILTERS.map((k) => [k, sp.get(k) ?? ""]));
  const exportQs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  const filtered = Object.values(params).some(Boolean);

  const list = useApi<{ items: EntryItem[]; total: number }>(`/api/entries/list-entries?editionId=${edition.id}&page=${page}&pageSize=${PAGE_SIZE}&${exportQs}`);
  const options = useApi<FilterOptions>(`/api/entries/entry-filter-options?editionId=${edition.id}`);

  const actions = (
    <>
      <Button variant="secondary" asChild className="min-h-11"><a href={`/api/export/entries?format=xlsx${exportQs ? `&${exportQs}` : ""}`}><Download aria-hidden />{t("export.xlsx")}</a></Button>
      <Button variant="secondary" asChild className="min-h-11"><a href={`/api/export/entries?format=csv${exportQs ? `&${exportQs}` : ""}`}><Download aria-hidden />{t("export.csv")}</a></Button>
      <Button asChild className="min-h-11"><Link href="/registration/register"><UserPlus aria-hidden />{t("register")}</Link></Button>
    </>
  );

  return (
    <Loaded query={list}>
      {(data) => {
        const total = data?.total ?? 0;
        const rows: EntryListRow[] = (data?.items ?? []).map((e) => ({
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
            <PageHeader title={t("title")} description={`${edition.year} · ${t("count", { count: total })}`} actions={actions} />
            {options.data && <EntriesFilters options={options.data} />}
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
                <EntriesTable rows={rows} canOrganize={can({ role }, "planning.manage")} />
                <Pager page={page} pageCount={Math.max(1, Math.ceil(total / PAGE_SIZE))} params={params} base="/registration/entries" />
                <p className="mt-4 text-xs text-muted">{t("export_hint")}</p>
              </>
            )}
          </>
        );
      }}
    </Loaded>
  );
}

export default function EntriesPage() {
  const t = useTranslations("entries");
  return (
    <StaffPage need="registration.write">
      {({ edition, role }) =>
        edition ? (
          <Suspense><Entries edition={edition} role={role} /></Suspense>
        ) : (
          <>
            <PageHeader title={t("title")} />
            <EmptyState icon={<ClipboardList />} title={t("noEdition")} description={t("noEditionDesc")} />
          </>
        )
      }
    </StaffPage>
  );
}
