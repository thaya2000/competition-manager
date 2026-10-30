/** Canonical grade values stored on Entry.grade, in school order. */
export const GRADE_OPTIONS = ["LKG", "UKG", "Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6", "Grade 7", "Grade 8"] as const;

/** Last year's grade + 1 when it is a recognisable grade; null when it is free text. */
export function suggestNextGrade(last: string | null | undefined): string | null {
  const g = (last ?? "").trim();
  if (!g) return null;
  const upper = g.toUpperCase();
  if (upper === "LKG") return "UKG";
  if (upper === "UKG") return "Grade 1";
  const m = /^(?:grade\s*)?(\d{1,2})$/i.exec(g);
  if (!m) return null;
  return `Grade ${Number(m[1]) + 1}`;
}
