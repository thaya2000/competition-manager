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

export type AgeMode = "single" | "range";

/** One age is kept in `from`; anything with an upper end is a range. */
export const ageMode = ({ from, to }: AgeRange): AgeMode => (to === null && from !== null ? "single" : "range");

export const toSingle = ({ from, to }: AgeRange): AgeRange => ({ from: from ?? to, to: null });

/** A range needs its upper end, and it cannot be below the lower one. */
export function ageProblem(mode: AgeMode, { from, to }: AgeRange): "needsTo" | "backwards" | null {
  if (mode === "single" || from === null) return null;
  if (to === null) return "needsTo";
  return from > to ? "backwards" : null;
}
