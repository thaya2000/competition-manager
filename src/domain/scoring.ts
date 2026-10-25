const SCALE = 10000;

/** Round to 4 decimal places (matches Decimal(8,4)). */
export function round4(n: number): number {
  return Math.round(n * SCALE) / SCALE;
}

/** Compare two numbers at 4dp: negative, 0, positive. */
export function cmp4(a: number, b: number): number {
  return Math.round(a * SCALE) - Math.round(b * SCALE);
}

export function eq4(a: number, b: number): boolean {
  return cmp4(a, b) === 0;
}

export type MarkError = "NOT_A_NUMBER" | "NEGATIVE" | "ABOVE_MAX" | "NOT_MULTIPLE_OF_STEP";

export interface MarkValidation {
  ok: boolean;
  error?: MarkError;
}

export function validateMark(value: number, maxMarks: number, step: number): MarkValidation {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return { ok: false, error: "NOT_A_NUMBER" };
  }
  const v = Math.round(value * SCALE);
  if (v < 0) return { ok: false, error: "NEGATIVE" };
  if (v > Math.round(maxMarks * SCALE)) return { ok: false, error: "ABOVE_MAX" };
  const s = Math.round(step * SCALE);
  if (s > 0 && v % s !== 0) return { ok: false, error: "NOT_MULTIPLE_OF_STEP" };
  return { ok: true };
}

/** Sum of a judge's marks (exact at 4dp). */
export function judgeTotal(marks: readonly number[]): number {
  return marks.reduce((acc, m) => acc + Math.round(m * SCALE), 0) / SCALE;
}

/** Average of submitted judge totals, rounded to 4dp; null when none. */
export function averageScore(totals: readonly number[]): number | null {
  if (totals.length === 0) return null;
  const sum = totals.reduce((acc, t) => acc + Math.round(t * SCALE), 0);
  return round4(sum / totals.length / SCALE);
}

export function formatScore(score: number | null, digits = 2): string {
  return score === null ? "" : score.toFixed(digits);
}

export interface SheetCompleteness {
  complete: boolean;
  missing: { participantId: string; criterionId: string }[];
}

/** marks: participantId -> criterionId -> value. Only present participants are required. */
export function sheetCompleteness(
  presentParticipantIds: readonly string[],
  criterionIds: readonly string[],
  marks: Record<string, Record<string, number | null | undefined> | undefined>,
): SheetCompleteness {
  const missing: SheetCompleteness["missing"] = [];
  for (const pid of presentParticipantIds) {
    for (const cid of criterionIds) {
      const v = marks[pid]?.[cid];
      if (v === null || v === undefined || !Number.isFinite(v)) {
        missing.push({ participantId: pid, criterionId: cid });
      }
    }
  }
  return { complete: missing.length === 0, missing };
}
