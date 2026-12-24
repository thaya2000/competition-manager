/** A category's ages, kept as text: "10-14" (range), "10" (one age), "-9" (9 and under). */
export type AgeRange = { from: number | null; to: number | null };

const AGE = "([1-9][0-9]?)";

/** Reads the stored form, and older notes such as "Age 10 to 14 on 1 January". Other notes give null. */
export function parseAge(text: string | null | undefined): AgeRange | null {
  const s = (text ?? "").trim();
  let m = new RegExp(`^${AGE}?-${AGE}$`).exec(s);
  if (m) return { from: m[1] ? Number(m[1]) : null, to: Number(m[2]) };
  m = new RegExp(`^${AGE}$`).exec(s);
  if (m) return { from: Number(m[1]), to: null };
  m = new RegExp(`^ages? ${AGE} (?:to|-) ?${AGE}\\b`, "i").exec(s);
  if (m) return { from: Number(m[1]), to: Number(m[2]) };
  m = new RegExp(`^ages? ${AGE} and under\\b`, "i").exec(s);
  if (m) return { from: null, to: Number(m[1]) };
  return null;
}

export function formatAge({ from, to }: AgeRange): string {
  if (to === null) return from === null ? "" : String(from);
  if (from === to) return String(to);
  return `${from ?? ""}-${to}`;
}

export const ageBackwards = ({ from, to }: AgeRange) => from !== null && to !== null && from > to;
