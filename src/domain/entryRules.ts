export interface RoundLike {
  sequence: number;
  status: string;
}

/** README 6.3: a competition is "seated" once its first round has left DRAFT. */
export function isFirstRoundSeated(rounds: RoundLike[]): boolean {
  if (rounds.length === 0) return false;
  const first = rounds.reduce((a, b) => (b.sequence < a.sequence ? b : a));
  return first.status !== "DRAFT";
}

export interface ParticipationDiff {
  added: string[];
  removed: string[];
  kept: string[];
}

export function diffCompetitions(current: string[], next: string[]): ParticipationDiff {
  const cur = new Set(current);
  const nxt = new Set(next);
  return {
    added: [...nxt].filter((c) => !cur.has(c)),
    removed: [...cur].filter((c) => !nxt.has(c)),
    kept: [...nxt].filter((c) => cur.has(c)),
  };
}

/** Competitions touched by the diff whose first round is already seated. */
export function lockedChanges(diff: ParticipationDiff, seatedByCompetition: Record<string, boolean>): string[] {
  return [...diff.added, ...diff.removed].filter((c) => seatedByCompetition[c]);
}

export interface MergeEntryLike {
  editionId: string;
}

/** Edition ids where both people already have an entry (a merge must be refused). */
export function mergeConflicts(keep: MergeEntryLike[], remove: MergeEntryLike[]): string[] {
  const k = new Set(keep.map((e) => e.editionId));
  return [...new Set(remove.map((e) => e.editionId).filter((id) => k.has(id)))];
}

/** Fields blank on the kept person that the removed person has: used to enrich on merge. */
export function fillBlanks<T extends Record<string, unknown>>(keep: T, remove: T, fields: (keyof T)[]): Partial<T> {
  const out: Partial<T> = {};
  for (const f of fields) {
    const kv = keep[f];
    if ((kv === null || kv === undefined || kv === "") && remove[f]) out[f] = remove[f];
  }
  return out;
}
