import { getLocale, getTranslations } from "next-intl/server";
import { ScrollText } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { BatchesList } from "@/components/certificates/batches-list";
import { CertificatesTabs, type CertTab } from "@/components/certificates/certificates-tabs";
import { GeneratePanel } from "@/components/certificates/generate-panel";
import { TemplateList } from "@/components/certificates/template-list";
import { requireUser } from "@/lib/auth/session";
import { assertCan } from "@/lib/auth/permissions";
import { currentEdition } from "@/lib/edition";
import { localized } from "@/lib/i18n/localized";
import { getScopeOptions, listBatches, listTemplates } from "@/server/queries/certificates";

const TABS: CertTab[] = ["generate", "batches", "templates"];

export default async function CertificatesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser();
  assertCan(user, "certificates.manage");
  const [t, locale, edition, sp] = await Promise.all([getTranslations("certificates"), getLocale(), currentEdition(), searchParams]);
  const header = <PageHeader title={t("title")} description={t("subtitle")} />;
  if (!edition) return <>{header}<EmptyState icon={<ScrollText />} title={t("noEdition")} description={t("noEditionDesc")} /></>;

  const [scope, batches, templates] = await Promise.all([getScopeOptions(edition.id), listBatches(edition.id), listTemplates(edition.id)]);
  const initial = TABS.find((x) => x === sp.tab) ?? "generate";

  return (
    <>
      {header}
      <CertificatesTabs
        initial={initial}
        batchCount={batches.length}
        generate={
          <GeneratePanel
            options={{
              includeAbsent: scope.includeAbsent,
              categories: scope.categories.map((c) => ({
                id: c.id,
                label: localized(locale, c.name, c.nameTa),
                competitions: c.competitions.map((x) => ({ id: x.id, label: localized(locale, x.name, x.nameTa) })),
              })),
            }}
          />
        }
        batches={<BatchesList onGenerateHref="/certificates" batches={batches.map((b) => ({ ...b, createdAt: b.createdAt.toISOString(), log: b.log.map((l) => ({ ...l, at: l.at.toISOString() })) }))} />}
        templates={<TemplateList templates={templates.map((x) => ({ id: x.id, name: x.name, kind: x.kind, locale: x.locale, isDefault: x.isDefault, used: x._count.certificates }))} />}
      />
    </>
  );
}
