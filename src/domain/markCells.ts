import { judgeTotal, validateMark, type MarkError } from "./scoring";

export interface MarkCriterionLimits {
  id: string;
  max: number;
  step: number;
}

/** Typed text of one mark cell -> number, or null when empty/unparseable. Accepts a decimal comma. */
export function parseMarkText(text: string | undefined): number | null {
  if (text === undefined || text.trim() === "") return null;
  const n = Number(text.trim().replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Empty is fine (just incomplete); anything else is validated against max and step. */
export function markCellError(text: string, c: Pick<MarkCriterionLimits, "max" | "step">): { code: MarkError; max: number; step: number } | null {
  const s = text.trim();
  if (s === "") return null;
  const v = validateMark(Number(s.replace(",", ".")), c.max, c.step);
  return v.ok ? null : { code: v.error!, max: c.max, step: c.step };
}

/** Judge total of a row of typed cells, ignoring empty and invalid cells. */
export function rowTotalFromText(text: Record<string, string> | undefined, criteria: MarkCriterionLimits[]): number {
  const vals: number[] = [];
  for (const c of criteria) {
    const raw = text?.[c.id];
    if (raw === undefined || markCellError(raw, c)) continue;
    const n = parseMarkText(raw);
    if (n !== null) vals.push(n);
  }
  return judgeTotal(vals);
}
