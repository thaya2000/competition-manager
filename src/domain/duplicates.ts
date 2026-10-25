export interface PersonLike {
  id: string;
  firstName: string;
  lastName: string;
  /** ISO date (YYYY-MM-DD) or null */
  dateOfBirth: string | null;
  phone?: string | null;
}

export interface DuplicateResult<T extends PersonLike = PersonLike> {
  exact: T[];
  likely: T[];
}

/** Trim, collapse spaces, lowercase, remove punctuation (letters/marks/digits of any script are kept). */
export function normalizeName(input: string): string {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizePhone(input: string | null | undefined): string {
  return (input ?? "").replace(/\D/g, "");
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[b.length];
}

function fullName(p: { firstName: string; lastName: string }): string {
  return normalizeName(`${p.firstName} ${p.lastName}`);
}
function swappedName(p: { firstName: string; lastName: string }): string {
  return normalizeName(`${p.lastName} ${p.firstName}`);
}

/** Levenshtein <= maxDistance on full name, in given or first/last swapped order. */
export function namesSimilar(
  a: { firstName: string; lastName: string },
  b: { firstName: string; lastName: string },
  maxDistance = 2,
): boolean {
  const fa = fullName(a);
  return (
    levenshtein(fa, fullName(b)) <= maxDistance ||
    levenshtein(fa, swappedName(b)) <= maxDistance
  );
}

export function isExactDuplicate(
  a: Omit<PersonLike, "id">,
  b: Omit<PersonLike, "id">,
): boolean {
  return (
    !!a.dateOfBirth &&
    a.dateOfBirth === b.dateOfBirth &&
    normalizeName(a.firstName) === normalizeName(b.firstName) &&
    normalizeName(a.lastName) === normalizeName(b.lastName)
  );
}

export function findDuplicates<T extends PersonLike>(
  candidate: Omit<PersonLike, "id"> & { id?: string },
  existing: T[],
): DuplicateResult<T> {
  const exact: T[] = [];
  const likely: T[] = [];
  const phone = normalizePhone(candidate.phone);
  for (const p of existing) {
    if (candidate.id && p.id === candidate.id) continue;
    if (isExactDuplicate(candidate, p)) {
      exact.push(p);
      continue;
    }
    const similar = namesSimilar(candidate, p);
    const sameDob = !!candidate.dateOfBirth && candidate.dateOfBirth === p.dateOfBirth;
    const samePhone = phone.length > 0 && phone === normalizePhone(p.phone);
    if ((sameDob || samePhone) && similar) likely.push(p);
  }
  return { exact, likely };
}
