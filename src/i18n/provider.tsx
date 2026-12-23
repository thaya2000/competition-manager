"use client";

import { useEffect, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { NextIntlClientProvider } from "next-intl";
import { CHANGED_EVENT } from "@/lib/api/client";
import { LOCALE_COOKIE, messages, type Locale } from "./messages";

const timeZone = process.env.NEXT_PUBLIC_TZ_EVENT ?? "Asia/Colombo";

const read = (): Locale => (document.cookie.split("; ").includes(`${LOCALE_COOKIE}=ta`) ? "ta" : "en");

/**
 * Switching language is a write like any other, so the change event re-reads the cookie.
 * The old words fade into the new ones instead of jumping, where the browser can do that.
 */
const subscribe = (onChange: () => void) => {
  let shown = read();
  const changed = () => {
    if (read() === shown) return;
    shown = read();
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return onChange();
    document.startViewTransition(async () => {
      flushSync(onChange);
      await document.fonts.ready; // Tamil letters may still be loading the first time
    });
  };
  window.addEventListener(CHANGED_EVENT, changed);
  return () => window.removeEventListener(CHANGED_EVENT, changed);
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
