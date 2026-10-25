import { cmp4 } from "./scoring";

export interface AdvEntry {
  id: string;
  score: number | null;
  present: boolean;
}

export interface AdvHeat {
  heat: string;
  entries: AdvEntry[];
  /** overrides the default advance count for this heat */
  advanceCount?: number;
}

export interface Advancer {
  heat: string;
  id: string;
  score: number;
}

export interface AdvanceNotice {
  heat: string;
  /** configured advance count */
  advanceCount: number;
  /** actual advancing count */
  actual: number;
  /** number advancing beyond advanceCount due to a tie at cut-off */
  extra: number;
  /** tied cut-off score */
  score: number;
}

export interface AdvancementResult {
  advancing: Advancer[];
  notices: AdvanceNotice[];
}

export function computeAdvancement(
  heats: readonly AdvHeat[],
  defaultAdvance: number,
): AdvancementResult {
  const advancing: Advancer[] = [];
  const notices: AdvanceNotice[] = [];
  for (const h of heats) {
    const n = h.advanceCount ?? defaultAdvance;
    if (n <= 0) continue;
    const eligible = h.entries
      .filter((e): e is AdvEntry & { score: number } => e.present && e.score !== null)
      .map((e, idx) => ({ e, idx }))
      .sort((a, b) => cmp4(b.e.score, a.e.score) || a.idx - b.idx)
      .map((x) => x.e);
    if (eligible.length === 0) continue;
    let chosen = eligible;
    if (eligible.length > n) {
      const cutoff = eligible[n - 1].score;
      chosen = eligible.filter((e) => cmp4(e.score, cutoff) >= 0);
    }
    for (const e of chosen) advancing.push({ heat: h.heat, id: e.id, score: e.score });
    if (chosen.length > n) {
      notices.push({
        heat: h.heat,
        advanceCount: n,
        actual: chosen.length,
        extra: chosen.length - n,
        score: eligible[n - 1].score,
      });
    }
  }
  return { advancing, notices };
}
