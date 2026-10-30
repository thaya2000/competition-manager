import { getLocale, getTranslations } from "next-intl/server";
import { FileUp, History } from "lucide-react";
import { ImportWizard } from "@/components/import/import-wizard";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { currentEdition } from "@/lib/edition";
import { localized } from "@/lib/i18n/localized";

export default async function ImportPage() {
  const user = await requireUser();
  const t = await getTranslations("import");
  const locale = await getLocale();
  const edition = await currentEdition();

  if (!edition) {
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState icon={<FileUp />} title={t("noEdition")} description={t("noEditionDesc")} />
      </>
    );
  }
  if (edition.status === "ARCHIVED") {
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState icon={<FileUp />} title={t("archived")} description={t("archivedDesc")} />
      </>
    );
  }
  if (!can(user, "registration.write")) {
    return (
      <>
        <PageHeader title={t("title")} />
        <EmptyState icon={<FileUp />} title={t("forbidden")} description={t("forbiddenDesc")} />
      </>
    );
  }

  const [categories, batches] = await Promise.all([
    db.ageCategory.findMany({ where: { editionId: edition.id }, orderBy: { sortOrder: "asc" }, include: { competitions: { orderBy: { sortOrder: "asc" } } } }),
    db.importBatch.findMany({ where: { editionId: edition.id }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  const lookups = {
    categories: categories.map((c) => ({
      code: c.code,
      label: `${c.code} · ${localized(locale, c.name, c.nameTa)}`,
      competitions: c.competitions.map((p) => ({ code: p.code, label: localized(locale, p.name, p.nameTa) })),
    })),
  };
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: process.env.TZ_EVENT ?? "Asia/Colombo" });

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        crumbs={[{ label: t("crumb"), href: "/registration/entries" }, { label: t("title") }]}
      />
      {categories.length === 0 ? (
        <EmptyState icon={<FileUp />} title={t("noCategories")} description={t("noCategoriesDesc")} />
      ) : (
        <ImportWizard lookups={lookups} />
      )}

      <section className="mt-10" aria-labelledby="history-h">
        <h2 id="history-h" className="mb-3 flex items-center gap-2 text-lg font-semibold"><History className="size-5 text-muted" aria-hidden />{t("history.title")}</h2>
        {batches.length === 0 ? (
          <p className="text-sm text-muted">{t("history.empty")}</p>
        ) : (
          <ul className="divide-y divide-border rounded-[12px] border border-border bg-card">
            {batches.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <div className="min-w-0">
                  <p className="break-words font-medium">{b.fileName}</p>
                  <p className="text-muted">
                    {fmt.format(b.createdAt)} · {t("history.counts", { created: b.createdCount, skipped: b.skippedCount })}
                  </p>
                </div>
                <a className="inline-flex min-h-11 items-center font-medium text-primary underline" href={`/api/import/report/${b.id}`}>{t("history.report")}</a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
