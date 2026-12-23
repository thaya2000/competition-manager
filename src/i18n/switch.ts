import { apiPost } from "@/lib/api/client";
import { LOCALE_COOKIE, type Locale } from "./messages";

export const LOCALE_EVENT = "cm:locale";

/**
 * Changes the words on screen at once, then tells the server so it is remembered.
 * Nothing is fetched again: names come from the API in both languages.
 */
export async function switchLocale(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
  window.dispatchEvent(new Event(LOCALE_EVENT));
  await apiPost("/api/shell/set-locale", { locale }, { quiet: true });
}
