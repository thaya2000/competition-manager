"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { NextIntlClientProvider, useLocale } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { BoardView } from "@/components/dashboard/board-view";
import { dashboardMessages, resolveLang } from "@/components/dashboard/messages";
import { Loaded, useApi } from "@/components/setup/staff-page";
import type { BoardSnapshot } from "@/lib/api/dashboard-types";

/** With no edition there is nothing to show yet. */
const empty = (): BoardSnapshot => ({
  generatedAt: new Date().toISOString(),
  tz: "UTC",
  publicResultsEnabled: false,
  edition: { year: new Date().getFullYear(), name: { en: "", ta: null }, venue: null, logoUrl: null },
  competitions: [],
});

function Board() {
  const lang = resolveLang(useSearchParams().get("lang") ?? undefined, useLocale());
  // Open to everyone only when the edition allows public results; otherwise the API says 401 and staff sign in first.
  const board = useApi<BoardSnapshot>("/api/board", { gcTime: 0 });
  const staff = useQuery({
    queryKey: ["signed-in"],
    queryFn: async () => ((await (await fetch("/api/auth/session", { cache: "no-store" })).json()) as { user: unknown }).user !== null,
  });
  return (
    <NextIntlClientProvider locale={lang} messages={dashboardMessages(lang)}>
      <Loaded query={board}>{(snapshot) => <BoardView initial={snapshot ?? empty()} isStaff={!!staff.data} lang={lang} />}</Loaded>
    </NextIntlClientProvider>
  );
}

export default function BoardPage() {
  return (
    <Suspense>
      <Board />
    </Suspense>
  );
}
