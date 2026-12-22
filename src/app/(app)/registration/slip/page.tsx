"use client";

import { Suspense } from "react";
import Link from "next/link";
import { notFound, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { UserPlus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { localized } from "@/lib/i18n/localized";
import type { SlipEntry } from "@/lib/api/registration-types";
import { PrintButton } from "./print-button";
import { withQueryId } from "@/components/with-query-id";

function Slips({ entries }: { entries: SlipEntry[] }) {
  const t = useTranslations("register");
  const locale = useLocale();
  const entry = entries[0]!;
  return (
    <>
      <div className="no-print">
        <PageHeader
          title={t("slip.title")}
          crumbs={[{ label: t("title"), href: "/registration/register" }, { label: entry.indexNumber }]}
          actions={
            <>
              <Button asChild variant="secondary" size="lg">
                <Link href="/registration/register"><UserPlus /> {t("slip.another")}</Link>
              </Button>
              <PrintButton />
            </>
          }
        />
      </div>
      {entries.map((entry) => {
        const p = entry.person;
        const name = locale === "ta" && p.firstNameTa ? `${p.firstNameTa} ${p.lastNameTa ?? ""}`.trim() : `${p.firstName} ${p.lastName}`;
        const competitions = entry.participations;
        return (
      <article key={entry.id} className="mb-6 break-after-page mx-auto max-w-xl rounded-[16px] border border-border bg-card p-6 text-center shadow-sm print:max-w-none print:rounded-none print:border-0 print:shadow-none sm:p-10">
        <p className="text-sm text-muted">{localized(locale, entry.edition.name, entry.edition.nameTa)}</p>
        <p className="mt-4 text-sm font-medium uppercase tracking-wide text-muted">{t("slip.indexNumber")}</p>
        <p className="nums display my-2 text-6xl font-bold leading-none tracking-tight sm:text-7xl">{entry.indexNumber}</p>
        <h2 className="mt-6 text-2xl font-semibold">{name}</h2>
        <p className="nums mt-1 text-sm text-muted">{p.personCode}</p>

        <dl className="mt-8 grid grid-cols-2 gap-4 border-t border-border pt-6 text-left text-sm">
          <div>
            <dt className="text-muted">{t("slip.category")}</dt>
            <dd className="font-medium">{localized(locale, entry.category.name, entry.category.nameTa)}</dd>
          </div>
          <div>
            <dt className="text-muted">{t("slip.grade")}</dt>
            <dd className="font-medium">{entry.grade}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-muted">{t("slip.school")}</dt>
            <dd className="font-medium">{entry.school}</dd>
          </div>
          <div className="col-span-2">
            <dt className="mb-1 text-muted">{t("slip.competitions")}</dt>
            <dd>
              <ul className="space-y-1">
                {competitions.map((x) => (
                  <li key={x.competition.id} className="font-medium">{localized(locale, x.competition.name, x.competition.nameTa)}</li>
                ))}
              </ul>
            </dd>
          </div>
        </dl>
        <p className="mt-8 text-xs text-muted">{t("slip.bring")}</p>
      </article>
        );
      })}
    </>
  );
}

function Load({ entryId }: { entryId: string }) {
  const ids = [entryId, ...(useSearchParams().get("ids") ?? "").split(",").filter(Boolean)].join(",");
  const query = useApi<{ items: SlipEntry[] }>(`/api/entries/slips?ids=${encodeURIComponent(ids)}`);
  return (
    <Loaded query={query}>
      {(data) => {
        if (!data?.items.length) notFound();
        return <Slips entries={data.items} />;
      }}
    </Loaded>
  );
}

function SlipPage({ id: entryId }: { id: string }) {
  return <StaffPage need="registration.write">{() => <Suspense><Load entryId={decodeURIComponent(entryId)} /></Suspense>}</StaffPage>;
}

export default withQueryId(SlipPage);
