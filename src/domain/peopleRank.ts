import { normalizeName, normalizePhone } from "./duplicates";

export type ParsedQuery = {
  raw: string;
  norm: string;
  tokens: string[];
  /** Normalised "P-00042" when the query looks like a person code. */
  code: string | null;
  /** ISO date when the query looks like a date of birth. */
  dob: string | null;
  digits: string;
};

export type RankablePerson = {
  personCode: string;
  firstNameNorm: string;
  lastNameNorm: string;
  dateOfBirth: string;
  phone: string | null;
  guardianPhone: string | null;
};

function parseDob(q: string): string | null {
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(q);
  let y: string, mo: string, d: string;
  if (m) [, y, mo, d] = m;
  else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(q))) [, d, mo, y] = m;
  else return null;
  const s = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const dt = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === s ? s : null;
}

export function parseQuery(input: string): ParsedQuery {
  const raw = input.trim();
  const codeMatch = /^p[-\s]?(\d{1,6})$/i.exec(raw);
  const norm = normalizeName(raw);
  return {
    raw,
    norm,
    tokens: norm.split(" ").filter(Boolean),
    code: codeMatch ? `P-${codeMatch[1].padStart(5, "0")}` : null,
    dob: parseDob(raw),
    digits: normalizePhone(raw),
  };
}

/** Higher is better; 0 means no meaningful match. */
export function scorePerson(q: ParsedQuery, p: RankablePerson): number {
  let s = 0;
  if (q.code && p.personCode === q.code) s += 1000;
  if (q.dob && p.dateOfBirth === q.dob) s += 400;
  if (q.digits.length >= 4 && !q.dob) {
    for (const ph of [p.phone, p.guardianPhone]) {
      const d = normalizePhone(ph);
      if (!d) continue;
      if (d === q.digits) s = Math.max(s, 500);
      else if (d.endsWith(q.digits)) s = Math.max(s, 300);
      else if (d.includes(q.digits)) s = Math.max(s, 150);
    }
  }
  if (q.tokens.length > 0 && !q.code && !q.dob && !/^[\d\s+()-]+$/.test(q.raw)) {
    const full = `${p.firstNameNorm} ${p.lastNameNorm}`;
    const swapped = `${p.lastNameNorm} ${p.firstNameNorm}`;
    if (q.norm === full || q.norm === swapped) s += 800;
    let tokenScore = 0;
    const words = [p.firstNameNorm, p.lastNameNorm];
    for (const t of q.tokens) {
      if (words.some((w) => w === t)) tokenScore += 120;
      else if (words.some((w) => w.startsWith(t))) tokenScore += 90;
      else if (words.some((w) => w.includes(t))) tokenScore += 40;
      else return s; // every typed word must match something
    }
    s += tokenScore;
  }
  return s;
}
