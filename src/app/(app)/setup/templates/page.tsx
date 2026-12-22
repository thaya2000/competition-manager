"use client";

import { useTranslations } from "next-intl";
import { ScrollText } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { TemplateList } from "@/components/certificates/template-list";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import type { Template } from "@/lib/api/setup-types";

function Templates({ editionId }: { editionId: string }) {
  const query = useApi<Template[]>(`/api/certificates/list-templates?editionId=${editionId}`);
  return (
    <Loaded query={query}>
      {(list) => <TemplateList templates={(list ?? []).map((x) => ({ id: x.id, name: x.name, kind: x.kind, locale: x.locale, isDefault: x.isDefault, used: x._count?.certificates ?? 0 }))} />}
    </Loaded>
  );
}

export default function TemplatesPage() {
  const t = useTranslations("certificates");
  return (
    <StaffPage need="certificates.manage">
      {({ edition }) => (
        <>
          <PageHeader title={t("templates.title")} description={t("templates.subtitle")} />
          {edition ? <Templates editionId={edition.id} /> : <EmptyState icon={<ScrollText />} title={t("noEdition")} description={t("noEditionDesc")} />}
        </>
      )}
    </StaffPage>
  );
}
