"use client";

import { notFound } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { SchemeEditor } from "@/components/schemes/editor";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import type { EditionRow, SchemeDetail } from "@/lib/api/setup-types";
import { withQueryId } from "@/components/with-query-id";

function Scheme({ id, edition }: { id: string; edition: EditionRow | null }) {
  const t = useTranslations("schemes");
  const locale = useLocale();
  const query = useApi<SchemeDetail>(`/api/schemes/get-scheme?id=${encodeURIComponent(id)}`);
  return (
    <Loaded query={query}>
      {(scheme) => {
        if (!scheme) notFound();
        return (
          <>
            <PageHeader title={scheme.name} crumbs={[{ label: t("crumbSetup") }, { label: t("title"), href: "/setup/schemes" }, { label: scheme.name }]} />
            {/* key resets editor state after a save redirects to a new version */}
            <SchemeEditor editionId={edition?.id ?? ""} editionName={(locale === "ta" && edition?.nameTa) || edition?.name || ""} key={scheme.id} schemeId={scheme.id} initial={{ name: scheme.name, nameTa: scheme.nameTa, criteria: scheme.criteria }} usage={scheme.usage} />
          </>
        );
      }}
    </Loaded>
  );
}

function SchemePage({ id }: { id: string }) {
  return <StaffPage need="setup.manage">{({ edition }) => <Scheme id={decodeURIComponent(id)} edition={edition} />}</StaffPage>;
}

export default withQueryId(SchemePage);
