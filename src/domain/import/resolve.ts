import { normalizeHeader } from "./headers";

export interface CategoryRef {
  id: string;
  code: string;
  name: string;
  nameTa: string | null;
}
export interface CompetitionRef {
  id: string;
  ageCategoryId: string;
  code: string;
  name: string;
  nameTa: string | null;
}

const key = normalizeHeader;

function lookup<T extends { code: string; name: string; nameTa: string | null }>(items: T[], value: string): T | null {
  const k = key(value);
  if (!k) return null;
  return (
    items.find((i) => key(i.code) === k) ??
    items.find((i) => key(i.name) === k) ??
    items.find((i) => i.nameTa && key(i.nameTa) === k) ??
    null
  );
}

/** By code first, then English name, then Tamil name; case and punctuation insensitive. */
export function resolveCategory(value: string, categories: CategoryRef[]): CategoryRef | null {
  return lookup(categories, value);
}

export function splitCompetitions(value: string): string[] {
  return value
    .split(/[;,|\n\r]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Resolves competition tokens inside one category. Unknown tokens are returned separately. */
export function resolveCompetitions(
  value: string,
  categoryId: string,
  competitions: CompetitionRef[],
): { ids: string[]; unknown: string[] } {
  const inCat = competitions.filter((c) => c.ageCategoryId === categoryId);
  const ids: string[] = [];
  const unknown: string[] = [];
  for (const token of splitCompetitions(value)) {
    const c = lookup(inCat, token);
    if (!c) unknown.push(token);
    else if (!ids.includes(c.id)) ids.push(c.id);
  }
  return { ids, unknown };
}
