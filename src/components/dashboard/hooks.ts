"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useLocale } from "next-intl";
import { localized } from "@/lib/i18n/localized";
import type { L } from "@/server/queries/dashboard";

const QUERY = "(prefers-reduced-motion: reduce)";

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(QUERY);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}

/** Pick the right language for bilingual snapshot fields. */
export function useL() {
  const locale = useLocale();
  return useCallback((l: L) => localized(locale, l.en, l.ta), [locale]);
}

export function formatClock(iso: string | number, locale: string, tz: string, seconds = false) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    ...(seconds ? { second: "2-digit" } : {}),
  }).format(new Date(iso));
}
