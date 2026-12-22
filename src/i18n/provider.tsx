"use client";

import { useEffect, useSyncExternalStore } from "react";
import { NextIntlClientProvider } from "next-intl";
import { CHANGED_EVENT } from "@/lib/api/client";
import { LOCALE_COOKIE, messages, type Locale } from "./messages";

const timeZone = process.env.NEXT_PUBLIC_TZ_EVENT ?? "Asia/Colombo";

const read = (): Locale => (document.cookie.split("; ").includes(`${LOCALE_COOKIE}=ta`) ? "ta" : "en");

/** Switching language is a write like any other, so the change event re-reads the cookie. */
const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGED_EVENT, onChange);
  return () => window.removeEventListener(CHANGED_EVENT, onChange);
};

/** The pages are built once, ahead of time, so the language is only known in the browser. */
export function I18nProvider({ children }: { children: React.ReactNode }) {
  const locale = useSyncExternalStore<Locale | null>(subscribe, read, () => null);
  useEffect(() => {
    if (locale) document.documentElement.lang = locale;
  }, [locale]);
  if (!locale) return null;
  return (
    <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone={timeZone}>
      {children}
    </NextIntlClientProvider>
  );
}
