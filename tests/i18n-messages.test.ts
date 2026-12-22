import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { locales, messages } from "@/i18n/messages";

describe("bundled messages", () => {
  for (const l of locales) {
    it(`${l}: every file in messages/${l} is loaded`, () => {
      const files = fs.readdirSync(path.resolve(__dirname, "../messages", l)).filter((f) => f.endsWith(".json"));
      expect(Object.keys(messages[l]).sort()).toEqual(files.map((f) => f.replace(/\.json$/, "")).sort());
    });
  }
});
