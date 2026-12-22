"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ListChecks, Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { SchemeList } from "@/components/schemes/scheme-list";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import type { SchemeListItem } from "@/lib/api/setup-types";

function Schemes({ editionId }: { editionId: string | null }) {
  const t = useTranslations("schemes");
  const list = useApi<{ items: SchemeListItem[] }>(`/api/schemes/list-schemes?editionId=${editionId ?? ""}`);
  const create = (
    <Button asChild size="lg"><Link href="/setup/schemes/new"><Plus aria-hidden />{t("new")}</Link></Button>
  );

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} crumbs={[{ label: t("crumbSetup") }, { label: t("title") }]} actions={editionId ? create : undefined} />
      {!editionId ? (
        <EmptyState icon={<ListChecks />} title={t("noEdition.title")} description={t("noEdition.description")} />
      ) : (
        <Loaded query={list}>
          {(data) =>
            data?.items.length ? <SchemeList items={data.items} /> : <EmptyState icon={<ListChecks />} title={t("empty.title")} description={t("empty.description")} actions={create} />
          }
        </Loaded>
      )}
    </>
  );
}

export default function SchemesPage() {
  return <StaffPage need="setup.manage">{({ edition }) => <Schemes editionId={edition?.id ?? null} />}</StaffPage>;
}
