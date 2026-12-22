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

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} crumbs={[{ label: t("crumb"), href: "/registration/entries" }, { label: t("title") }]} />
      <Loaded query={options}>
        {(o) =>
          !o?.categories.length ? (
            <EmptyState icon={<FileUp />} title={t("noCategories")} description={t("noCategoriesDesc")} />
          ) : (
            <ImportWizard
              lookups={{
                categories: o.categories.map((c) => ({
                  code: c.code,
                  label: `${c.code} · ${localized(locale, c.name, c.nameTa)}`,
                  competitions: c.competitions.map((p) => ({ code: p.code ?? "", label: localized(locale, p.name, p.nameTa) })),
                })),
              }}
            />
          )
        }
      </Loaded>

      <section className="mt-10" aria-labelledby="history-h">
        <h2 id="history-h" className="mb-3 flex items-center gap-2 text-lg font-semibold"><History className="size-5 text-muted" aria-hidden />{t("history.title")}</h2>
        <Loaded query={batches}>
          {(b) =>
            !b?.items.length ? (
              <p className="text-sm text-muted">{t("history.empty")}</p>
            ) : (
              <ul className="divide-y divide-border rounded-[12px] border border-border bg-card">
                {b.items.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{x.fileName}</p>
                      <p className="text-muted">{fmt.format(new Date(x.createdAt))} · {t("history.counts", { created: x.createdCount, skipped: x.skippedCount })}</p>
                    </div>
                    <a className="inline-flex min-h-11 items-center font-medium text-primary underline" href={`/api/import/report/${x.id}`}>{t("history.report")}</a>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </section>
    </>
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
