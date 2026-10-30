import { IMPORT_FIELDS, type ImportField } from "./types";

/** Lowercase, drop everything but letters, marks and digits (any script). */
export function normalizeHeader(h: string): string {
  return h
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, "");
}

// Normalized synonyms, English and Tamil (spaces and punctuation removed).
const SYNONYMS: Record<ImportField, string[]> = {
  firstName: ["firstname", "givenname", "forename", "fname", "first", "முதல்பெயர்", "இயற்பெயர்", "பெயர்"],
  lastName: ["lastname", "surname", "familyname", "lname", "last", "கடைசிபெயர்", "குடும்பப்பெயர்", "குடும்பபெயர்", "பின்பெயர்"],
  firstNameTa: ["firstnameta", "firstnametamil", "tamilfirstname", "fnameta", "முதல்பெயர்தமிழ்", "பெயர்தமிழ்"],
  lastNameTa: ["lastnameta", "lastnametamil", "tamillastname", "surnameta", "surnametamil", "கடைசிபெயர்தமிழ்", "குடும்பப்பெயர்தமிழ்"],
  dateOfBirth: ["dateofbirth", "dob", "birthdate", "birthday", "born", "பிறந்ததிகதி", "பிறந்ததேதி", "பிறந்தநாள்", "பிறந்ததினம்", "பிறப்புதிகதி"],
  school: ["school", "schoolname", "institution", "பள்ளி", "பாடசாலை", "பள்ளிபெயர்"],
  grade: ["grade", "class", "standard", "வகுப்பு", "தரம்"],
  category: ["category", "agecategory", "agegroup", "group", "பிரிவு", "வயதுப்பிரிவு", "வயதுபிரிவு"],
  competitions: ["competitions", "competition", "events", "event", "items", "போட்டிகள்", "போட்டி", "நிகழ்வுகள்"],
  phone: ["phone", "phonenumber", "mobile", "contact", "contactnumber", "tel", "telephone", "தொலைபேசி", "கைப்பேசி", "தொடர்புஎண்"],
  guardianName: ["guardian", "guardianname", "parent", "parentname", "பாதுகாவலர்", "பெற்றோர்", "பாதுகாவலர்பெயர்"],
  guardianPhone: ["guardianphone", "guardiancontact", "parentphone", "parentcontact", "பாதுகாவலர்தொலைபேசி"],
  email: ["email", "emailaddress", "mail", "மின்னஞ்சல்"],
  address: ["address", "homeaddress", "முகவரி"],
};

/** A header cell may hold several languages, e.g. "First name" newline "முதல் பெயர்", or "A / B". */
function headerTokens(h: string): string[] {
  const parts = h.split(/[\n\r/|]+/).map(normalizeHeader).filter(Boolean);
  const whole = normalizeHeader(h);
  return whole && !parts.includes(whole) ? [...parts, whole] : parts;
}

function score(tokens: string[], field: ImportField): number {
  let best = 0;
  for (const t of tokens) {
    for (const s of SYNONYMS[field]) {
      if (t === s) best = Math.max(best, 100 + s.length);
      else if (s.length >= 4 && t.includes(s)) best = Math.max(best, s.length);
    }
  }
  return best;
}

/** Maps each field to a column index (or null). Each column is used at most once. */
export function guessMapping(headers: string[]): Record<ImportField, number | null> {
  const tokens = headers.map(headerTokens);
  const pairs: { col: number; field: ImportField; s: number }[] = [];
  tokens.forEach((t, col) => {
    for (const field of IMPORT_FIELDS) {
      const s = score(t, field);
      if (s > 0) pairs.push({ col, field, s });
    }
  });
  pairs.sort((a, b) => b.s - a.s || a.col - b.col);
  const out = Object.fromEntries(IMPORT_FIELDS.map((f) => [f, null])) as Record<ImportField, number | null>;
  const usedCols = new Set<number>();
  for (const p of pairs) {
    if (out[p.field] !== null || usedCols.has(p.col)) continue;
    out[p.field] = p.col;
    usedCols.add(p.col);
  }
  return out;
}
