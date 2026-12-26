import { parseDate } from "./import/dates";

/** Calendar dates as plain yyyy-mm-dd text, with no time zone involved. */
export type Ymd = { y: number; m: number; d: number }; // m is 1-12

const pad = (n: number) => String(n).padStart(2, "0");
export const toIso = ({ y, m, d }: Ymd) => `${y}-${pad(m)}-${pad(d)}`;
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** Reads what a person types into a date box: the import formats, plus 8 digits as ddmmyyyy. */
export function typedDate(text: string): Ymd | null {
  let s = text.trim();
  if (/^\d+$/.test(s)) {
    if (s.length !== 8) return null; // half-typed, not a spreadsheet serial number
    s = `${s.slice(0, 2)}/${s.slice(2, 4)}/${s.slice(4)}`;
  }
  const r = parseDate(s);
  if (!r.ok) return null;
  const [y, m, d] = r.iso.split("-").map(Number);
  return { y, m, d };
}

/** dd/mm/yyyy for the text box; "" when there is no date. */
export function showDate(iso: string): string {
  const p = typedDate(iso);
  return p ? `${pad(p.d)}/${pad(p.m)}/${p.y}` : "";
}

export function shiftMonth(y: number, m: number, by: number): { y: number; m: number } {
  const i = y * 12 + (m - 1) + by;
  return { y: Math.floor(i / 12), m: (i % 12) + 1 };
}

/** The month as whole weeks starting on Monday; null is a blank cell. */
export function monthCells(y: number, m: number): (number | null)[] {
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const cells: (number | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: daysInMonth(y, m) }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  return cells;
}

/** The date `by` days after a yyyy-mm-dd date. */
export function addDays(iso: string, by: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
}
