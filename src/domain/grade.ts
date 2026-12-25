/** Canonical grade values stored on Entry.grade, in school order. */
export const GRADE_OPTIONS = ["Pre-KG", "LKG", "UKG", "Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6", "Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12", "Grade 13"] as const;

/** Last year's grade + 1 when it is a recognisable grade; null when it is free text. */
export function suggestNextGrade(last: string | null | undefined): string | null {
  const g = (last ?? "").trim();
  if (!g) return null;
  const upper = g.toUpperCase();
  if (upper === "PRE-KG") return "LKG";
  if (upper === "LKG") return "UKG";
  if (upper === "UKG") return "Grade 1";
  const m = /^(?:grade\s*)?(\d{1,2})$/i.exec(g);
  if (!m) return null;
  return `Grade ${Number(m[1]) + 1}`;
}

/**
 * The age category a grade belongs to: one named after the grade, else one whose name lists it
 * ("Middle (Grades 8 and 9)", "Senior (Grades 10 to 13)"). Null when the names do not say.
 */
export function categoryForGrade<T extends { name: string }>(grade: string, categories: T[]): T | null {
  const wanted = grade.trim().toLowerCase();
  const named = categories.find((c) => c.name.trim().toLowerCase() === wanted);
  const n = Number(/^grade\s*(\d{1,2})$/.exec(wanted)?.[1] ?? NaN);
  if (named || Number.isNaN(n)) return named ?? null;
  return (
    categories.find((c) => {
      const m = /grades\s+(\d{1,2})\s*(and|to|-|–)\s*(\d{1,2})/i.exec(c.name);
      return !!m && n >= Number(m[1]) && n <= Number(m[3]);
    }) ?? null
  );
}
