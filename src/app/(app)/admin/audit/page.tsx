"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { History } from "lucide-react";
import { useTranslations } from "next-intl";
import { AuditFiltersForm } from "@/components/admin/audit-filters";
import { AuditTimeline } from "@/components/admin/audit-timeline";
import { PageHeader } from "@/components/page-header";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { DEFAULT_SIZE, PagingBar, readSize } from "@/components/ui/paging-bar";
import type { AuditFilters } from "@/lib/api/admin";

type Page = { items: React.ComponentProps<typeof AuditTimeline>["rows"]; total: number; page: number; pages: number };
type Editions = { items: React.ComponentProps<typeof AuditFiltersForm>["editions"] };

const KEYS = ["actor", "action", "entity", "from", "to", "edition"] as const;

function Audit() {
  const t = useTranslations("admin.audit");
  const sp = useSearchParams();
  const router = useRouter();
  const size = readSize(sp.get("size"));
  const filters: AuditFilters = { page: Number(sp.get("page")) || 1 };
  for (const k of KEYS) filters[k] = sp.get(k) || undefined;
  const filtered = KEYS.some((k) => filters[k]);
  const url = (page: number, rows = size) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, page: page > 1 ? page : undefined, size: rows !== DEFAULT_SIZE ? rows : undefined })) if (v) q.set(k, String(v));
    return q.toString();
  };
  const href = (page: number, rows = size) => (url(page, rows) ? `/admin/audit?${url(page, rows)}` : "/admin/audit");
  const list = useApi<Page>(`/api/audit/list-audit?${url(filters.page ?? 1)}&pageSize=${size}`);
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
                  <AuditTimeline rows={d!.items} />
                  <PagingBar className="mt-4" page={d!.page} pageCount={d!.pages} total={d!.total} size={size} href={(p) => href(p)}
                    onSize={(n) => router.push(href(1, n))} />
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
