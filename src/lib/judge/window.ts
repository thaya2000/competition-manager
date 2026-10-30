/** Offset (ms) of `tz` from UTC at the given instant. */
function tzOffsetMs(utcMs: number, tz: string): number {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const g = (t: string) => Number(p.find((x) => x.type === t)!.value);
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - Math.floor(utcMs / 1000) * 1000;
}

/** Wall-clock time (`YYYY-MM-DD`, `HH:mm`) in `tz` to a UTC Date. */
export function zonedToUtc(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  return new Date(guess - tzOffsetMs(guess - tzOffsetMs(guess, tz), tz));
}

/** UTC Date to `YYYY-MM-DDTHH:mm` wall clock in tz (for datetime-local inputs). */
export function utcToZonedInput(d: Date, tz: string): string {
  const off = tzOffsetMs(d.getTime(), tz);
  return new Date(d.getTime() + off).toISOString().slice(0, 16);
}

/** "YYYY-MM-DDTHH:mm" in tz to UTC Date. */
export function zonedInputToUtc(v: string, tz: string): Date {
  const [date, time] = v.split("T");
  return zonedToUtc(date, time, tz);
}

export const DEFAULT_WINDOW = { from: "06:00", until: "23:59" } as const;
