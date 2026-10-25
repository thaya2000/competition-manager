import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import fs from "node:fs";
import path from "node:path";

export const locales = ["en", "ta"] as const;
export type Locale = (typeof locales)[number];
export const LOCALE_COOKIE = "cm_locale";

/** Messages live in messages/<locale>/<namespace>.json; each file is one top-level namespace. */
function loadMessages(locale: Locale) {
  const dir = path.join(process.cwd(), "messages", locale);
  const out: Record<string, unknown> = {};
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith(".json")) out[f.replace(/\.json$/, "")] = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  }
  return out;
}

export default getRequestConfig(async () => {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale: Locale = c === "ta" ? "ta" : "en";
  return { locale, messages: loadMessages(locale), timeZone: process.env.TZ_EVENT ?? "Asia/Colombo" };
});
