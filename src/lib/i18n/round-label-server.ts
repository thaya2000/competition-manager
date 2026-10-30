import fs from "node:fs";
import path from "node:path";
import { getLocale, getTranslations } from "next-intl/server";
import { roundLabelParts } from "@/domain";
import { formatRoundLabel } from "./round-label";

type RoundMessages = { single: string; final: string; heat: string };

function roundMessages(locale: string): RoundMessages {
  const file = path.join(process.cwd(), "messages", locale === "ta" ? "ta" : "en", "common.json");
  return (JSON.parse(fs.readFileSync(file, "utf8")) as { round: RoundMessages }).round;
}

/**
 * Server-side labeller: `const roundLabel = await getRoundLabel(); roundLabel(round)` (needs stage + sequence).
 * Pass a locale to label in a language other than the request's (print pages choose their own).
 */
export async function getRoundLabel(locale?: string) {
  if (!locale || locale === (await getLocale())) {
    const t = await getTranslations("common");
    return (r: { stage: string; sequence: number }) => formatRoundLabel(t, r);
  }
  const m = roundMessages(locale);
  return (r: { stage: string; sequence: number }) => {
    const p = roundLabelParts(r.stage, r.sequence);
    return p.kind === "heat" ? m.heat.replace("{letter}", p.letter) : p.kind === "final" ? m.final : m.single;
  };
}
