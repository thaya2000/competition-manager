"use client";

import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { CertificateDesigner } from "@/components/certificates/certificate-designer";
import { TemplateEditor } from "@/components/certificates/template-editor";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import type { Template } from "@/lib/api/setup-types";
import { withQueryId } from "@/components/with-query-id";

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
            {tpl.design ? <CertificateDesigner key={tpl.id} template={tpl} /> : <TemplateEditor
              key={tpl.id}
              template={{ id: tpl.id, name: tpl.name, kind: tpl.kind, locale: tpl.locale === "ta" ? "ta" : "en", html: tpl.html, css: tpl.css ?? "", backgroundUrl: tpl.backgroundUrl, pageSize: tpl.pageSize, orientation: tpl.orientation }}
            />}
          </>
        );
      }}
    </Loaded>
  );
}

function TemplateEditPage({ id }: { id: string }) {
  return <StaffPage need="certificates.manage">{() => <Edit id={decodeURIComponent(id)} />}</StaffPage>;
}

export default withQueryId(TemplateEditPage);
