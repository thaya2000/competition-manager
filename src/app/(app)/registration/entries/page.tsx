"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ClipboardList, Download, FileUp, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { InfoHint } from "@/components/ui/info-hint";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { EntriesFilters } from "@/components/entries/entries-filters";
import { EntriesTable, type EntryListRow } from "@/components/entries/entries-table";
import { Pager } from "@/components/entries/pager";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { can, type Role } from "@/lib/auth/permissions";
import { localized } from "@/lib/i18n/localized";
import { cn } from "@/lib/utils";
import type { EditionRow } from "@/lib/api/setup-types";
import type { EntryItem, FilterOptions } from "@/lib/api/registration-types";

const PAGE_SIZES = [10, 25, 50, 100];
const DEFAULT_SIZE = 25;
const FILTERS = ["q", "category", "competition", "school", "status", "source"];

function Entries({ edition, role }: { edition: EditionRow; role: Role }) {
  const t = useTranslations("entries");
  const locale = useLocale();
  const sp = useSearchParams();
  const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
  const asked = Number(sp.get("size"));
  const size = PAGE_SIZES.includes(asked) ? asked : DEFAULT_SIZE;
  const router = useRouter();
  const params = Object.fromEntries(FILTERS.map((k) => [k, sp.get(k) ?? ""]));
  const exportQs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  const filtered = Object.values(params).some(Boolean);

  const list = useApi<{ items: EntryItem[]; total: number }>(`/api/entries/list-entries?editionId=${edition.id}&page=${page}&pageSize=${size}&${exportQs}`);
  const options = useApi<FilterOptions>(`/api/entries/entry-filter-options?editionId=${edition.id}`);

  const pagerParams = { ...params, size: size === DEFAULT_SIZE ? "" : String(size) };
  // a new page size starts again from page 1
  const resize = (next: number) => {
    const q = new URLSearchParams(sp.toString());
    q.delete("page");
    if (next === DEFAULT_SIZE) q.delete("size");
    else q.set("size", String(next));
    router.replace(`/registration/entries?${q.toString()}`, { scroll: false });
  };
  const actions = (
    <>
      <Button variant="secondary" asChild className="min-h-11 rounded-full px-4"><a href={`/api/export/entries?format=xlsx${exportQs ? `&${exportQs}` : ""}`}><Download aria-hidden />{t("export.xlsx")}</a></Button>
      <Button variant="secondary" asChild className="min-h-11 rounded-full px-4"><a href={`/api/export/entries?format=csv${exportQs ? `&${exportQs}` : ""}`}><Download aria-hidden />{t("export.csv")}</a></Button>
      <Button asChild className="min-h-11 rounded-full bg-gradient-to-br from-[#6d75f6] to-[#4338ca] px-5 text-white shadow-[0_10px_22px_-8px_rgb(67_56_202/0.7)]"><Link href="/registration/register"><UserPlus aria-hidden />{t("register")}</Link></Button>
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
          category: localized(locale, e.ageCategory.name, e.ageCategory.nameTa),
          school: e.school,
          grade: e.grade,
          competitions: [...e.participations].sort((a, b) => a.competition.sortOrder - b.competition.sortOrder).map((p) => localized(locale, p.competition.name, p.competition.nameTa)),
          status: e.status,
        }));
        const pages = Math.max(1, Math.ceil(total / size));
        return (
          // the list scrolls; the paging bar stays at the bottom
          <div data-fill className="flex min-h-0 flex-1 flex-col gap-2">
            <div className="mac-scroll -mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-1 [&>header]:mb-3">
            <PageHeader title={t("title")} description={`${edition.year}, ${t("count", { count: total })}`} actions={actions} />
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
              </>
            )}
            </div>
            {rows.length > 0 && (
              <div className="mb-1 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[20px] border border-border bg-card p-2 pl-4 shadow-[var(--shadow-lg)]">
                <div role="group" aria-label={t("perPage")} className="flex items-center gap-2">
                  <span className="text-sm text-muted">{t("perPage")}</span>
                  <div className="flex gap-0.5 rounded-[14px] border border-border bg-background p-0.5">
                    {PAGE_SIZES.map((n) => (
                      <button key={n} type="button" aria-pressed={n === size} onClick={() => resize(n)}
                        className={cn("press nums min-h-11 min-w-11 rounded-[12px] px-2 text-sm font-semibold transition-colors", n === size ? "bg-card text-primary shadow-[var(--shadow-md)]" : "text-muted [@media(hover:hover)]:hover:text-foreground")}>
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="flex items-center gap-2 text-sm text-muted">
                  <span className="nums font-medium text-foreground">{t("showing", { from: (page - 1) * size + 1, to: (page - 1) * size + rows.length, total })}</span>
                  <InfoHint>{t("export_hint")}</InfoHint>
                </p>
                <Pager page={page} pageCount={pages} params={pagerParams} base="/registration/entries" className="mt-0" />
              </div>
            )}
          </div>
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
