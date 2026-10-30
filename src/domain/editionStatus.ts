export const EDITION_FLOW = ["DRAFT", "REGISTRATION", "PLANNING", "COMPETING", "RESULTS", "ARCHIVED"] as const;
export type EditionStatusKey = (typeof EDITION_FLOW)[number];

/** Moves one step forward or back; archiving is only allowed from RESULTS. */
export function allowedTransitions(status: string): EditionStatusKey[] {
  const i = EDITION_FLOW.indexOf(status as EditionStatusKey);
  if (i < 0) return [];
  const out: EditionStatusKey[] = [];
  if (i > 0) out.push(EDITION_FLOW[i - 1]);
  if (i < EDITION_FLOW.length - 1) out.push(EDITION_FLOW[i + 1]);
  return out;
}

export function canTransition(from: string, to: string): boolean {
  return (allowedTransitions(from) as string[]).includes(to);
}
