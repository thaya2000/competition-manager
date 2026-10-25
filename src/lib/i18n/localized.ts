/** Pick the Tamil field when locale is "ta" and it is non-empty; else English. */
export function localized(locale: string, en: string, ta?: string | null) {
  return locale === "ta" && ta ? ta : en;
}
