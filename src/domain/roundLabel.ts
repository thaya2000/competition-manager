import { heatLabel } from "./heats";

export type RoundStageKey = "SINGLE" | "HEAT" | "FINAL";
export type RoundLabelParts = { kind: "single" } | { kind: "final" } | { kind: "heat"; letter: string };

/** Structured, locale-free description of a round; heats are numbered by sequence (1 -> A). */
export function roundLabelParts(stage: RoundStageKey | string, sequence: number): RoundLabelParts {
  if (stage === "FINAL") return { kind: "final" };
  if (stage === "HEAT") return { kind: "heat", letter: heatLabel(Math.max(0, sequence - 1)) };
  return { kind: "single" };
}
