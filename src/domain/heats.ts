export interface HeatParticipant {
  id: string;
  indexNumber: string;
  indexSeq?: number;
  school?: string | null;
}

export type HeatOrder = "INDEX" | "SHUFFLE";

export interface HeatOptions {
  heatCount?: number;
  targetSize?: number;
  order?: HeatOrder;
  seed?: number;
  spreadSchools?: boolean;
}

/** Deterministic PRNG returning floats in [0,1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = items.slice();
  const rnd = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Sizes summing to n, differing by at most 1; larger heats first. */
export function evenSizes(n: number, heatCount: number): number[] {
  const base = Math.floor(n / heatCount);
  const extra = n % heatCount;
  return Array.from({ length: heatCount }, (_, i) => base + (i < extra ? 1 : 0));
}

export function resolveHeatCount(
  n: number,
  opts: Pick<HeatOptions, "heatCount" | "targetSize">,
): number {
  let count: number;
  if (opts.heatCount && opts.heatCount > 0) count = Math.floor(opts.heatCount);
  else if (opts.targetSize && opts.targetSize > 0) count = Math.ceil(n / opts.targetSize);
  else throw new Error("heatCount or targetSize required");
  return Math.max(1, Math.min(count, Math.max(n, 1)));
}

function compareIndex(a: HeatParticipant, b: HeatParticipant): number {
  if (a.indexSeq !== undefined && b.indexSeq !== undefined && a.indexSeq !== b.indexSeq) {
    return a.indexSeq - b.indexSeq;
  }
  return a.indexNumber < b.indexNumber ? -1 : a.indexNumber > b.indexNumber ? 1 : 0;
}

/** Orders so same-school participants are contiguous (largest schools first); school-less last. */
function groupBySchool<T extends HeatParticipant>(list: T[]): T[] {
  const groups = new Map<string, T[]>();
  const none: T[] = [];
  for (const p of list) {
    const key = (p.school ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    if (!key) {
      none.push(p);
      continue;
    }
    const g = groups.get(key);
    if (g) g.push(p);
    else groups.set(key, [p]);
  }
  const ordered = [...groups.values()]
    .map((g, i) => ({ g, i }))
    .sort((a, b) => b.g.length - a.g.length || a.i - b.i)
    .flatMap((x) => x.g);
  return [...ordered, ...none];
}

/** Distribute participants into heats whose sizes differ by at most 1. */
export function distributeHeats<T extends HeatParticipant>(
  participants: readonly T[],
  opts: HeatOptions,
): T[][] {
  const n = participants.length;
  if (n === 0) return [];
  const count = resolveHeatCount(n, opts);
  let seq: T[] = participants.slice().sort(compareIndex);
  if (opts.order === "SHUFFLE") seq = seededShuffle(seq, opts.seed ?? 0);

  const heats: T[][] = Array.from({ length: count }, () => []);
  if (opts.spreadSchools) {
    groupBySchool(seq).forEach((p, i) => heats[i % count].push(p));
  } else {
    let pos = 0;
    evenSizes(n, count).forEach((s, h) => {
      heats[h] = seq.slice(pos, pos + s);
      pos += s;
    });
  }
  return heats;
}

export function heatLabel(index: number): string {
  let s = "";
  let i = index;
  do {
    s = String.fromCharCode(65 + (i % 26)) + s;
    i = Math.floor(i / 26) - 1;
  } while (i >= 0);
  return s;
}
