import { cmp4 } from "./scoring";

export type RankingMode = "STANDARD" | "DENSE";

export interface RankInput {
  id: string;
  score: number | null;
  present: boolean;
}

export interface Ranked {
  id: string;
  score: number | null;
  /** null when unranked (absent or no score) */
  place: number | null;
}

export function rank(items: readonly RankInput[], mode: RankingMode = "STANDARD"): Ranked[] {
  const ranked = items.filter((i) => i.present && i.score !== null) as (RankInput & {
    score: number;
  })[];
  const unranked = items.filter((i) => !(i.present && i.score !== null));
  const sorted = ranked
    .map((r, idx) => ({ r, idx }))
    .sort((a, b) => cmp4(b.r.score, a.r.score) || a.idx - b.idx)
    .map((x) => x.r);

  const out: Ranked[] = [];
  let place = 0;
  let dense = 0;
  sorted.forEach((item, i) => {
    if (i === 0 || cmp4(item.score, sorted[i - 1].score) !== 0) {
      dense += 1;
      place = mode === "STANDARD" ? i + 1 : dense;
    }
    out.push({ id: item.id, score: item.score, place });
  });
  for (const u of unranked) out.push({ id: u.id, score: u.score, place: null });
  return out;
}

/** Everyone with place <= winnerPlaces (ties may yield more winners). */
export function winners(ranked: readonly Ranked[], winnerPlaces: number): Ranked[] {
  return ranked.filter((r) => r.place !== null && r.place <= winnerPlaces);
}
