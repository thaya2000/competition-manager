"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ScrollText } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { BatchesList, type BatchRow } from "@/components/certificates/batches-list";
import { CertificatesTabs, type CertTab } from "@/components/certificates/certificates-tabs";
import { GeneratePanel } from "@/components/certificates/generate-panel";
import { TemplateList } from "@/components/certificates/template-list";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import type { ScopeOptions } from "@/lib/api/certificates";
import type { Template } from "@/lib/api/setup-types";
import { localized } from "@/lib/i18n/localized";

const TABS: CertTab[] = ["generate", "batches", "templates"];

function Certificates({ editionId }: { editionId: string }) {
  const locale = useLocale();
  const tab = useSearchParams().get("tab");
  const scope = useApi<ScopeOptions>(`/api/certificates/get-scope-options?editionId=${editionId}`);
  const batches = useApi<BatchRow[]>(`/api/certificates/list-batches?editionId=${editionId}`);
  const templates = useApi<(Template & { _count: { certificates: number } })[]>(`/api/certificates/list-templates?editionId=${editionId}`);
  const initial = TABS.find((x) => x === tab) ?? "generate";

  return (
    <Loaded query={scope}>
      {(s) => (
        <Loaded query={batches}>
          {(b) => (
            <Loaded query={templates}>
              {(list) => (
                <CertificatesTabs
                  initial={initial}
                  batchCount={b!.length}
                  generate={
                    <GeneratePanel
                      options={{
                        includeAbsent: s!.includeAbsent,
                        categories: s!.categories.map((c) => ({
                          id: c.id,
                          label: localized(locale, c.name, c.nameTa),
                          competitions: c.competitions.map((x) => ({ id: x.id, label: localized(locale, x.name, x.nameTa) })),
                        })),
                      }}
                    />
                  }
                  batches={<BatchesList onGenerateHref="/certificates" batches={b!} />}
                  templates={<TemplateList templates={list!.map((x) => ({ id: x.id, name: x.name, kind: x.kind, locale: x.locale, isDefault: x.isDefault, used: x._count.certificates }))} />}
                />
              )}
            </Loaded>
          )}
        </Loaded>
      )}
    </Loaded>
  );
}

export default function CertificatesPage() {
  const t = useTranslations("certificates");
  return (
    <StaffPage need="certificates.manage">
      {({ edition }) => (
        <>
          <PageHeader title={t("title")} description={t("subtitle")} />
          {edition ? (
            <Suspense>
              <Certificates editionId={edition.id} />
            </Suspense>
          ) : (
            <EmptyState icon={<ScrollText />} title={t("noEdition")} description={t("noEditionDesc")} />
          )}
        </>
      )}
    </StaffPage>
  );
}
