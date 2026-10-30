import { seededShuffle } from "./heats";

export interface SchedRound {
  id: string;
  roomId: string | null;
  /** Start time in epoch ms; null when unscheduled. */
  startMs: number | null;
  seats: number;
}

export interface SchedRoom {
  id: string;
  capacity: number;
}

export type Conflict =
  | { type: "overlap"; withRoundId: string }
  | { type: "capacity"; seats: number; capacity: number };

/** Half-open intervals [start, start+duration) overlap. */
function overlaps(a: number, b: number, durationMs: number) {
  return a < b + durationMs && b < a + durationMs;
}

/** Conflicts per round: same room with overlapping time, or more seats than the room holds. */
export function detectConflicts(rounds: SchedRound[], rooms: SchedRoom[], durationMs: number): Map<string, Conflict[]> {
  const out = new Map<string, Conflict[]>();
  const add = (id: string, c: Conflict) => out.set(id, [...(out.get(id) ?? []), c]);
  const cap = new Map(rooms.map((r) => [r.id, r.capacity]));
  const placed = rounds.filter((r) => r.roomId && r.startMs != null);
  for (let i = 0; i < placed.length; i++) {
    const a = placed[i];
    const capacity = cap.get(a.roomId!);
    if (capacity != null && a.seats > capacity) add(a.id, { type: "capacity", seats: a.seats, capacity });
    for (let j = i + 1; j < placed.length; j++) {
      const b = placed[j];
      if (a.roomId === b.roomId && overlaps(a.startMs!, b.startMs!, durationMs)) {
        add(a.id, { type: "overlap", withRoundId: b.id });
        add(b.id, { type: "overlap", withRoundId: a.id });
      }
    }
  }
  return out;
}

/** Peak number of participants present at once in a room (sum of overlapping rounds at the busiest start time). */
export function peakLoad(rounds: SchedRound[], roomId: string, durationMs: number): number {
  const here = rounds.filter((r) => r.roomId === roomId && r.startMs != null);
  let peak = 0;
  for (const a of here) {
    const load = here.filter((b) => overlaps(a.startMs!, b.startMs!, durationMs)).reduce((s, b) => s + b.seats, 0);
    if (load > peak) peak = load;
  }
  return peak;
}

export type SeatOrderMode = "INDEX" | "RANDOM";

const collator = new Intl.Collator("en", { numeric: true });

/** Returns ids in seat order (seat 1 first). RANDOM is reproducible for the same seed. */
export function generateSeatOrder(items: { id: string; indexNumber: string }[], mode: SeatOrderMode, seed = 1): string[] {
  const byIndex = items.slice().sort((a, b) => collator.compare(a.indexNumber, b.indexNumber));
  return (mode === "RANDOM" ? seededShuffle(byIndex, seed) : byIndex).map((i) => i.id);
}

/** Fallback round length until the schema has a per-round duration (see docs/REQUESTS.md). */
export const DEFAULT_ROUND_MINUTES = 60;
