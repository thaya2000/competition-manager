import { createTranslator } from "next-intl";
import en from "../../../messages/en/print.json";
import ta from "../../../messages/ta/print.json";

export type DocT = (key: string, values?: Record<string, string | number>) => string;

/**
 * Translator for printed documents. The document language is chosen per print job (`?locale=`),
 * independent of the viewer's UI cookie, so messages are bundled rather than read from the request.
 */
export function docTranslator(locale: "en" | "ta"): DocT {
  const t = createTranslator({ locale, messages: { print: locale === "ta" ? ta : en }, namespace: "print.doc" });
  return (key, values) => (t as unknown as DocT)(key, values);
}

export function formatDateTime(d: Date | null, locale: "en" | "ta"): string | null {
  if (!d) return null;
  return d.toLocaleString(locale === "ta" ? "ta-LK" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: process.env.TZ_EVENT ?? "Asia/Colombo",
  });
}

/** Marks are shown with Western digits and no trailing zeros (README 14). */
export function formatMax(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}
