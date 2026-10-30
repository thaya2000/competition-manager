import Link from "next/link";
import { NextIntlClientProvider, createTranslator } from "next-intl";
import { getLocale } from "next-intl/server";
import { Lock, Trophy } from "lucide-react";
import { PublicResults } from "@/components/dashboard/public-results";
import { dashboardMessages, resolveLang } from "@/components/dashboard/messages";
import { EmptyState } from "@/components/states";
import { currentEdition } from "@/lib/edition";
import { localized } from "@/lib/i18n/localized";
import { cn } from "@/lib/utils";
import { publishedResults } from "@/server/queries/dashboard";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ lang?: string }> };

async function setup(searchParams: Props["searchParams"]) {
  const { lang: param } = await searchParams;
  const lang = resolveLang(param, await getLocale());
  const messages = dashboardMessages(lang);
  return { lang, messages, t: createTranslator({ locale: lang, messages, namespace: "dashboard.public" }) };
}

export async function generateMetadata({ searchParams }: Props) {
  const { t } = await setup(searchParams);
  return { title: t("title") };
}

/** Public, read-only winners list: place, name and school only. Lives at /public/results because /results is the staff area. */
export default async function PublicResultsPage({ searchParams }: Props) {
  const { lang, messages, t } = await setup(searchParams);
  const edition = await currentEdition();

  let body: React.ReactNode;
  if (!edition) {
    body = <EmptyState icon={<Trophy />} title={t("noEditionTitle")} description={t("noEditionDesc")} />;
  } else if (!edition.publicResultsEnabled) {
    body = <EmptyState icon={<Lock />} title={t("disabledTitle")} description={t("disabledDesc")} />;
  } else {
    const cards = await publishedResults(edition.id, { limit: 200, scores: false, order: "program" });
    body =
      cards.length === 0 ? (
        <EmptyState icon={<Trophy />} title={t("emptyTitle")} description={t("emptyDesc")} />
      ) : (
        <NextIntlClientProvider locale={lang} messages={messages}>
          <PublicResults cards={cards} />
        </NextIntlClientProvider>
      );
  }

  return (
    <div lang={lang} className="min-h-dvh bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 pb-safe pt-safe sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4 py-8">
          <div className="min-w-0">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">{t("title")}</p>
            <h1 className="mt-1 text-[1.75rem] font-semibold sm:text-[2.25rem]">
              {edition ? `${edition.year} · ${localized(lang, edition.name, edition.nameTa)}` : t("title")}
            </h1>
            {edition?.publicResultsEnabled && <p className="mt-1 text-muted">{t("subtitle", { name: localized(lang, edition.name, edition.nameTa) })}</p>}
          </div>
          <nav className="flex items-center rounded-full border border-border bg-card p-1 text-sm font-medium shadow-sm">
            {(["en", "ta"] as const).map((code) => (
              <Link
                key={code}
                href={`/public/results?lang=${code}`}
                replace
                lang={code}
                aria-current={lang === code ? "true" : undefined}
                className={cn("press inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-4", lang === code ? "bg-primary text-primary-fg" : "text-muted [@media(hover:hover)]:hover:text-foreground")}
              >
                {code === "en" ? "EN" : "தமிழ்"}
              </Link>
            ))}
          </nav>
        </header>
        <main className="pb-16">{body}</main>
      </div>
    </div>
  );
}
