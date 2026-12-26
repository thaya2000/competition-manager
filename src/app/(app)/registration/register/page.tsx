"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Layers } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { RegisterForm } from "@/components/register/register-form";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { localized } from "@/lib/i18n/localized";
import type { EditionRow } from "@/lib/api/setup-types";
import type { FilterOptions, PersonMatch } from "@/lib/api/registration-types";

function Form({ edition, header }: { edition: EditionRow; header: React.ReactNode }) {
  const t = useTranslations("register");
  const wanted = useSearchParams().get("person");
  // Fixed on arrival: a refetch after saving must not reset the form.
  const [personId] = useState(wanted);
  const options = useApi<FilterOptions>(`/api/entries/entry-filter-options?editionId=${edition.id}`);
  const person = useApi<PersonMatch>(personId ? `/api/people-search/get-person-match?id=${encodeURIComponent(personId)}&editionId=${edition.id}` : null);

  const form = (initialPerson: PersonMatch | null) => (
    <Loaded query={options}>
      {(o) =>
        !o?.categories.length ? (
          <EmptyState icon={<Layers />} title={t("noCategories.title")} description={t("noCategories.body")} actions={<Button asChild><Link href="/setup/categories">{t("noCategories.action")}</Link></Button>} />
        ) : (
          <RegisterForm
            key={initialPerson?.id ?? "new"}
            header={header}
            initialPerson={initialPerson}
            categories={o.categories.map((c) => ({ ...c, competitions: c.competitions.map((p) => ({ ...p, code: p.code ?? "" })) }))}
          />
        )
      }
    </Loaded>
  );
  return personId ? <Loaded query={person}>{form}</Loaded> : form(null);
}

export default function RegisterPage() {
  const t = useTranslations("register");
  const locale = useLocale();
  return (
    <StaffPage need="registration.write">
      {({ edition }) => {
        // the form takes the title with it, so it scrolls away and only the action bar stays
        const header = <PageHeader title={t("title")} description={edition ? t("description", { edition: localized(locale, edition.name, edition.nameTa) }) : undefined} />;
        return (
        <>
          {(!edition || edition.status === "ARCHIVED") && header}
          {!edition ? (
            <EmptyState icon={<Layers />} title={t("noEdition.title")} description={t("noEdition.body")} actions={<Button asChild><Link href="/setup/edition">{t("noEdition.action")}</Link></Button>} />
          ) : edition.status === "ARCHIVED" ? (
            <EmptyState icon={<Layers />} title={t("archived.title")} description={t("archived.body")} />
          ) : (
            <Suspense><Form edition={edition} header={header} /></Suspense>
          )}
        </>
        );
      }}
    </StaffPage>
  );
}
