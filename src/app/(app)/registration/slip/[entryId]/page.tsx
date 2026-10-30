import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { UserPlus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { localized } from "@/lib/i18n/localized";
import { PrintButton } from "./print-button";

export default async function SlipPage({ params, searchParams }: { params: Promise<{ entryId: string }>; searchParams: Promise<{ ids?: string }> }) {
  const user = await requireUser();
  if (!can(user, "registration.write")) notFound();
  const { entryId } = await params;
  const { ids } = await searchParams;
  const wanted = Array.from(new Set([entryId, ...(ids ?? "").split(",").filter(Boolean)])).slice(0, 200);
  const t = await getTranslations("register");
  const locale = await getLocale();
  const found = await db.entry.findMany({
    where: { id: { in: wanted }, edition: { entries: { some: { id: entryId } } } },
    include: {
      person: true,
      edition: true,
      ageCategory: true,
      participations: { include: { competition: true }, orderBy: { competition: { sortOrder: "asc" } } },
    },
  });
  const entries = wanted.map((id) => found.find((e) => e.id === id)).filter((e): e is (typeof found)[number] => !!e);
  const entry = entries[0];
  if (!entry) notFound();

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
        const competitions = entry.participations.filter((x) => !x.withdrawn);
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
            <dd className="font-medium">{localized(locale, entry.ageCategory.name, entry.ageCategory.nameTa)}</dd>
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
                  <li key={x.id} className="font-medium">{localized(locale, x.competition.name, x.competition.nameTa)}</li>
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
