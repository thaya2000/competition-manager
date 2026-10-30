import Link from "next/link";
import { redirect } from "next/navigation";
import { History } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { AuditFiltersForm } from "@/components/admin/audit-filters";
import { AuditTimeline } from "@/components/admin/audit-timeline";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { auditEditions, listAudit, type AuditFilters } from "@/server/queries/audit";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default async function AuditPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  if (!can(user, "audit.read")) redirect("/dashboard");
  const sp = await searchParams;
  const filters: AuditFilters = {
    actor: one(sp.actor), action: one(sp.action), entity: one(sp.entity), from: one(sp.from), to: one(sp.to), edition: one(sp.edition),
    page: Number(one(sp.page)) || 1,
  };
  const filtered = !!(filters.actor || filters.action || filters.entity || filters.from || filters.to || filters.edition);
  const t = await getTranslations("admin.audit");

  let data: Awaited<ReturnType<typeof listAudit>> | null = null;
  let editions: Awaited<ReturnType<typeof auditEditions>> = [];
  try { [data, editions] = await Promise.all([listAudit(filters), auditEditions()]); } catch { data = null; }
  if (!data) return (<><PageHeader title={t("title")} description={t("description")} /><ErrorState title={t("loadError")} description={t("loadErrorDesc")} action={<Button asChild variant="secondary"><Link href="/admin/audit">{t("clear")}</Link></Button>} /></>);

  const href = (page: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, page: page > 1 ? page : undefined })) if (v) q.set(k, String(v));
    const s = q.toString();
    return s ? `/admin/audit?${s}` : "/admin/audit";
  };

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <AuditFiltersForm values={filters} editions={editions} />
      {data.total === 0 ? (
        <EmptyState icon={<History />} title={filtered ? t("noMatch") : t("empty")} description={filtered ? t("noMatchDesc") : t("emptyDesc")} actions={filtered ? <Button asChild variant="secondary"><Link href="/admin/audit">{t("clear")}</Link></Button> : undefined} />
      ) : (
        <>
          <p className="nums mb-2 text-sm text-muted" aria-live="polite">{t("results", { count: data.total })}</p>
          <AuditTimeline rows={data.rows} />
          <nav aria-label="Pagination" className="mt-4 flex items-center justify-between gap-3">
            <Button asChild variant="secondary" className={data.page <= 1 ? "pointer-events-none opacity-50" : ""}><Link href={href(data.page - 1)} aria-disabled={data.page <= 1} tabIndex={data.page <= 1 ? -1 : undefined}>{t("prev")}</Link></Button>
            <span className="nums text-sm text-muted">{t("pageOf", { page: data.page, pages: data.pages })}</span>
            <Button asChild variant="secondary" className={data.page >= data.pages ? "pointer-events-none opacity-50" : ""}><Link href={href(data.page + 1)} aria-disabled={data.page >= data.pages} tabIndex={data.page >= data.pages ? -1 : undefined}>{t("next")}</Link></Button>
          </nav>
          <p className="mt-6 text-center text-xs text-muted">{t("readOnlyNote")}</p>
        </>
      )}
    </>
  );
}
