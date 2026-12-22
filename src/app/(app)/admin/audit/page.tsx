"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { History } from "lucide-react";
import { useTranslations } from "next-intl";
import { AuditFiltersForm } from "@/components/admin/audit-filters";
import { AuditTimeline } from "@/components/admin/audit-timeline";
import { PageHeader } from "@/components/page-header";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import type { AuditFilters } from "@/lib/api/admin";

type Page = { items: React.ComponentProps<typeof AuditTimeline>["rows"]; total: number; page: number; pages: number };
type Editions = { items: React.ComponentProps<typeof AuditFiltersForm>["editions"] };

const PAGE_SIZE = 25;
const KEYS = ["actor", "action", "entity", "from", "to", "edition"] as const;

function Audit() {
  const t = useTranslations("admin.audit");
  const sp = useSearchParams();
  const filters: AuditFilters = { page: Number(sp.get("page")) || 1 };
  for (const k of KEYS) filters[k] = sp.get(k) || undefined;
  const filtered = KEYS.some((k) => filters[k]);
  const url = (page: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, page: page > 1 ? page : undefined })) if (v) q.set(k, String(v));
    return q.toString();
  };
  const href = (page: number) => (url(page) ? `/admin/audit?${url(page)}` : "/admin/audit");
  const list = useApi<Page>(`/api/audit/list-audit?pageSize=${PAGE_SIZE}&${url(filters.page ?? 1)}`);
  const editions = useApi<Editions>("/api/audit/audit-editions");

  return (
    <Loaded query={editions}>
      {(e) => (
        <>
          <AuditFiltersForm key={sp.toString()} values={filters} editions={e!.items} />
          <Loaded query={list}>
            {(d) =>
              d!.total === 0 ? (
                <EmptyState icon={<History />} title={filtered ? t("noMatch") : t("empty")} description={filtered ? t("noMatchDesc") : t("emptyDesc")} actions={filtered ? <Button asChild variant="secondary"><Link href="/admin/audit">{t("clear")}</Link></Button> : undefined} />
              ) : (
                <>
                  <p className="nums mb-2 text-sm text-muted" aria-live="polite">{t("results", { count: d!.total })}</p>
                  <AuditTimeline rows={d!.items} />
                  <nav aria-label="Pagination" className="mt-4 flex items-center justify-between gap-3">
                    <Button asChild variant="secondary" className={d!.page <= 1 ? "pointer-events-none opacity-50" : ""}><Link href={href(d!.page - 1)} aria-disabled={d!.page <= 1} tabIndex={d!.page <= 1 ? -1 : undefined}>{t("prev")}</Link></Button>
                    <span className="nums text-sm text-muted">{t("pageOf", { page: d!.page, pages: d!.pages })}</span>
                    <Button asChild variant="secondary" className={d!.page >= d!.pages ? "pointer-events-none opacity-50" : ""}><Link href={href(d!.page + 1)} aria-disabled={d!.page >= d!.pages} tabIndex={d!.page >= d!.pages ? -1 : undefined}>{t("next")}</Link></Button>
                  </nav>
                  <p className="mt-6 text-center text-xs text-muted">{t("readOnlyNote")}</p>
                </>
              )
            }
          </Loaded>
        </>
      )}
    </Loaded>
  );
}

export default function AuditPage() {
  const t = useTranslations("admin.audit");
  return (
    <StaffPage need="audit.read">
      {() => (
        <>
          <PageHeader title={t("title")} description={t("description")} />
          <Suspense>
            <Audit />
          </Suspense>
        </>
      )}
    </StaffPage>
  );
}
