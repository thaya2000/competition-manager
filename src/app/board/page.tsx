import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NextIntlClientProvider, createTranslator } from "next-intl";
import { getLocale } from "next-intl/server";
import { BoardView } from "@/components/dashboard/board-view";
import { dashboardMessages, resolveLang } from "@/components/dashboard/messages";
import { currentUser } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { eventTz, getBoardSnapshot, type BoardSnapshot } from "@/server/queries/dashboard";

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ lang?: string }> }): Promise<Metadata> {
  const lang = resolveLang((await searchParams).lang, await getLocale());
  const t = createTranslator({ locale: lang, messages: dashboardMessages(lang), namespace: "dashboard.board" });
  return { title: t("label") };
}

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const { lang: langParam } = await searchParams;
  const lang = resolveLang(langParam, await getLocale());
  const [edition, user] = await Promise.all([currentEdition(), currentUser()]);

  // Open to everyone only when the edition allows public results; otherwise staff sign in first.
  if (!user && !edition?.publicResultsEnabled) redirect("/login");

  const snapshot: BoardSnapshot = edition
    ? await getBoardSnapshot(edition)
    : {
        generatedAt: new Date().toISOString(),
        tz: eventTz(),
        publicResultsEnabled: false,
        edition: { year: new Date().getFullYear(), name: { en: "", ta: null }, venue: null, logoUrl: null },
        competitions: [],
      };

  return (
    <NextIntlClientProvider locale={lang} messages={dashboardMessages(lang)}>
      <BoardView initial={snapshot} isStaff={!!user} lang={lang} />
    </NextIntlClientProvider>
  );
}
