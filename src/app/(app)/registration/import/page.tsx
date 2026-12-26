"use client";

import { useLocale, useTranslations } from "next-intl";
import { FileUp, History } from "lucide-react";
import { ImportWizard } from "@/components/import/import-wizard";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { localized } from "@/lib/i18n/localized";
import type { EditionRow } from "@/lib/api/setup-types";
import type { FilterOptions, ImportBatch } from "@/lib/api/registration-types";

function Import({ edition }: { edition: EditionRow }) {
  const t = useTranslations("import");
  const locale = useLocale();
  const options = useApi<FilterOptions>(`/api/entries/entry-filter-options?editionId=${edition.id}`);
  const batches = useApi<{ items: ImportBatch[] }>("/api/import/batches");
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  const history = (
    <section aria-labelledby="history-h" className="flex flex-1 flex-col rounded-[20px] border border-border/60 bg-card p-4 shadow-[var(--shadow-md)]">
      <h2 id="history-h" className="mb-2 flex items-center gap-2 font-semibold"><History className="size-5 text-primary" aria-hidden />{t("history.title")}</h2>
      <Loaded query={batches}>
        {(b) =>
          !b?.items.length ? (
            <p className="flex min-h-24 flex-1 items-center justify-center rounded-[14px] border border-dashed border-border p-4 text-center text-sm text-muted">{t("history.empty")}</p>
          ) : (
            <ul className="mac-scroll max-h-56 divide-y divide-border overflow-y-auto">
              {b.items.map((x) => (
                <li key={x.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium" title={x.fileName}>{x.fileName}</p>
                    <p className="text-xs text-muted">{fmt.format(new Date(x.createdAt))}</p>
                    <p className="text-xs text-muted">{t("history.counts", { created: x.createdCount, skipped: x.skippedCount })}</p>
                  </div>
                  <a className="inline-flex min-h-11 shrink-0 items-center rounded-full px-3 font-semibold text-primary [@media(hover:hover)]:hover:bg-primary-soft" href={`/api/import/report/${x.id}`}>{t("history.report")}</a>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </section>
  );

  return (
    <div className="[&>header]:mb-3">
      <PageHeader title={t("title")} description={t("description")} />
      <Loaded query={options}>
        {(o) =>
          !o?.categories.length ? (
            <EmptyState icon={<FileUp />} title={t("noCategories")} description={t("noCategoriesDesc")} />
          ) : (
            <ImportWizard
              history={history}
              lookups={{
                categories: o.categories.map((c) => ({
                  code: c.code,
                  label: `${c.code}, ${localized(locale, c.name, c.nameTa)}`,
                  competitions: c.competitions.map((p) => ({ code: p.code ?? "", label: localized(locale, p.name, p.nameTa) })),
                })),
              }}
            />
          )
        }
      </Loaded>
    </div>
  );
}

export default function ImportPage() {
  const t = useTranslations("import");
  const notice = (title: string, desc: string) => (
    <>
      <PageHeader title={t("title")} />
      <EmptyState icon={<FileUp />} title={title} description={desc} />
    </>
  );
  return (
    <StaffPage need="registration.write">
      {({ edition }) => {
        if (!edition) return notice(t("noEdition"), t("noEditionDesc"));
        if (edition.status === "ARCHIVED") return notice(t("archived"), t("archivedDesc"));
        return <Import edition={edition} />;
      }}
    </StaffPage>
  );
}
