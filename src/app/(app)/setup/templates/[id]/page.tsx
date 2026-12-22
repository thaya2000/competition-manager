"use client";

import { use } from "react";
import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { TemplateEditor } from "@/components/certificates/template-editor";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import type { Template } from "@/lib/api/setup-types";

function Edit({ id }: { id: string }) {
  const t = useTranslations("certificates.templates");
  const query = useApi<Template>(`/api/certificates/get-template?id=${encodeURIComponent(id)}`);
  return (
    <Loaded query={query}>
      {(tpl) => {
        if (!tpl) notFound();
        return (
          <>
            <PageHeader title={tpl.name} crumbs={[{ label: t("title"), href: "/setup/templates" }, { label: tpl.name }]} />
            <TemplateEditor
              key={tpl.id}
              template={{ id: tpl.id, name: tpl.name, kind: tpl.kind, locale: tpl.locale === "ta" ? "ta" : "en", html: tpl.html, css: tpl.css ?? "", backgroundUrl: tpl.backgroundUrl, pageSize: tpl.pageSize, orientation: tpl.orientation }}
            />
          </>
        );
      }}
    </Loaded>
  );
}

export default function TemplateEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <StaffPage need="certificates.manage">{() => <Edit id={decodeURIComponent(id)} />}</StaffPage>;
}
