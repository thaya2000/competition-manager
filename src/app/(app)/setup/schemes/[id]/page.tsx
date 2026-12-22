"use client";

import { use } from "react";
import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { SchemeEditor } from "@/components/schemes/editor";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import type { SchemeDetail } from "@/lib/api/setup-types";

function Scheme({ id }: { id: string }) {
  const t = useTranslations("schemes");
  const query = useApi<SchemeDetail>(`/api/schemes/get-scheme?id=${encodeURIComponent(id)}`);
  return (
    <Loaded query={query}>
      {(scheme) => {
        if (!scheme) notFound();
        return (
          <>
            <PageHeader title={scheme.name} crumbs={[{ label: t("crumbSetup") }, { label: t("title"), href: "/setup/schemes" }, { label: scheme.name }]} />
            {/* key resets editor state after a save redirects to a new version */}
            <SchemeEditor key={scheme.id} schemeId={scheme.id} initial={{ name: scheme.name, nameTa: scheme.nameTa, criteria: scheme.criteria }} usage={scheme.usage} />
          </>
        );
      }}
    </Loaded>
  );
}

export default function SchemePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <StaffPage need="setup.manage">{() => <Scheme id={decodeURIComponent(id)} />}</StaffPage>;
}
