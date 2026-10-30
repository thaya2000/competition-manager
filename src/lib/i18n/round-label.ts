import { roundLabelParts } from "@/domain";

type T = (key: "round.single" | "round.final" | "round.heat", values?: { letter: string }) => string;

/** Localised round name from stage + sequence; use with the "common" namespace translator. */
export function formatRoundLabel(t: T, r: { stage: string; sequence: number }): string {
  const p = roundLabelParts(r.stage, r.sequence);
  return p.kind === "heat" ? t("round.heat", { letter: p.letter }) : t(p.kind === "final" ? "round.final" : "round.single");
}
