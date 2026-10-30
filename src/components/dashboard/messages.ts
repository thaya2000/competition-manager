import en from "../../../messages/en/dashboard.json";
import ta from "../../../messages/ta/dashboard.json";

export type DashLocale = "en" | "ta";

/** Board and public results choose their language with ?lang, independent of the staff cookie. */
export function resolveLang(param: string | undefined, fallback: string): DashLocale {
  if (param === "en" || param === "ta") return param;
  return fallback === "ta" ? "ta" : "en";
}

export const dashboardMessages = (locale: DashLocale) => ({ dashboard: locale === "ta" ? ta : en });
