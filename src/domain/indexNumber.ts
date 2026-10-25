export type SequenceScope = "EDITION" | "CATEGORY";

export interface IndexParts {
  year: number;
  categoryCode: string;
  seq: number;
}

export const DEFAULT_INDEX_PATTERN = "{YY}-{CAT}-{SEQ:4}";

const TOKEN_RE = /\{(YYYY|YY|CAT|SEQ(?::(\d+))?)\}/g;

export function formatIndexNumber(pattern: string, parts: IndexParts): string {
  return pattern.replace(TOKEN_RE, (_m, tok: string, width?: string) => {
    if (tok === "YYYY") return String(parts.year).padStart(4, "0");
    if (tok === "YY") return String(parts.year % 100).padStart(2, "0");
    if (tok === "CAT") return parts.categoryCode;
    return String(parts.seq).padStart(width ? Number(width) : 0, "0");
  });
}

export function previewIndexNumber(
  pattern: string,
  parts: Partial<IndexParts> = {},
): string {
  return formatIndexNumber(pattern, { year: 2026, categoryCode: "JR", seq: 42, ...parts });
}

/** Returns a list of problems; empty when the pattern is usable. */
export function validateIndexPattern(pattern: string): string[] {
  const errors: string[] = [];
  if (!pattern.trim()) errors.push("empty");
  if (!/\{SEQ(:\d+)?\}/.test(pattern)) errors.push("missing-seq");
  const leftovers = pattern.replace(TOKEN_RE, "");
  if (/[{}]/.test(leftovers)) errors.push("unknown-token");
  return errors;
}

/** Scope key under which a sequence counter lives. */
export function sequenceKey(scope: SequenceScope, categoryCode: string): string {
  return scope === "CATEGORY" ? `CAT:${categoryCode}` : "EDITION";
}
