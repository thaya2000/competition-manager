import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "messages");
const files = (locale: string) => readdirSync(join(root, locale)).filter((f) => f.endsWith(".json")).sort();

/** Flatten nested JSON into dotted key paths. */
function keys(obj: unknown, prefix = ""): string[] {
  if (obj && typeof obj === "object" && !Array.isArray(obj)) {
    return Object.entries(obj).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
  }
  return [prefix];
}
const load = (locale: string, file: string) => JSON.parse(readFileSync(join(root, locale, file), "utf8")) as unknown;
/** Placeholders like {count} must match between locales. */
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort();
function leaves(obj: unknown, prefix = ""): [string, string][] {
  if (obj && typeof obj === "object") return Object.entries(obj).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
  return [[prefix, String(obj)]];
}

describe("i18n message files", () => {
  it("en and ta have the same set of files", () => {
    expect(files("ta")).toEqual(files("en"));
  });

  for (const file of files("en")) {
    describe(file, () => {
      it("has identical keys in en and ta", () => {
        let ta: unknown;
        try { ta = load("ta", file); } catch { ta = {}; }
        const en = keys(load("en", file)).sort();
        const tk = keys(ta).sort();
        expect({ missingInTa: en.filter((k) => !tk.includes(k)), extraInTa: tk.filter((k) => !en.includes(k)) })
          .toEqual({ missingInTa: [], extraInTa: [] });
      });

      it("keeps the same {placeholders} and has no empty strings", () => {
        let ta: unknown;
        try { ta = load("ta", file); } catch { ta = {}; }
        const tMap = new Map(leaves(ta));
        for (const [k, v] of leaves(load("en", file))) {
          const other = tMap.get(k);
          if (other === undefined) continue;
          expect(other.trim().length, `${file}:${k} (ta) is empty`).toBeGreaterThan(0);
          expect(placeholders(other), `${file}:${k} placeholders`).toEqual(placeholders(v));
        }
      });
    });
  }
});
