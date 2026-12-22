/** Layout maths for the timetable grid. Times are minutes since midnight of the day shown. */
export const SNAP = 5;

export const snapMinutes = (m: number) => Math.round(m / SNAP) * SNAP;

/** Where a card dropped `top` minutes below the grid's first hour starts, kept inside the day. */
export function dropStart(dayStart: number, top: number, duration: number): number {
  return Math.min(Math.max(0, snapMinutes(dayStart + top)), Math.max(0, 1440 - duration));
}

/** Whole hours covering the usual working day and everything placed on it. */
export function hourRange(spans: readonly { start: number; end: number }[], usual = { start: 480, end: 1020 }) {
  const start = Math.min(usual.start, ...spans.map((s) => s.start));
  const end = Math.max(usual.end, ...spans.map((s) => s.end));
  return { start: Math.floor(start / 60) * 60, end: Math.min(1440, Math.ceil(end / 60) * 60) };
}

/** Side-by-side columns for cards that overlap in one room, so a double booking stays visible. */
export function lanes(spans: readonly { id: string; start: number; end: number }[]) {
  const out = new Map<string, { lane: number; of: number }>();
  let group: string[] = [];
  let ends: number[] = [];
  let groupEnd = -1;
  const close = () => {
    for (const id of group) out.get(id)!.of = ends.length;
    group = [];
    ends = [];
  };
  for (const s of [...spans].sort((a, b) => a.start - b.start || a.end - b.end)) {
    if (s.start >= groupEnd) close();
    let lane = ends.findIndex((e) => e <= s.start);
    if (lane < 0) lane = ends.length;
    ends[lane] = s.end;
    group.push(s.id);
    out.set(s.id, { lane, of: 1 });
    groupEnd = Math.max(groupEnd, s.end);
  }
  close();
  return out;
}

/** Every date from `from` to `to` (YYYY-MM-DD), at most `max` of them. */
export function datesBetween(from: string, to: string, max = 14): string[] {
  const out: string[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); out.length < max && d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}
