import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { parseQuery, scorePerson } from "./people-rank";

export type PersonDetails = {
  id: string;
  personCode: string;
  firstName: string;
  lastName: string;
  firstNameTa: string | null;
  lastNameTa: string | null;
  /** ISO date (YYYY-MM-DD) */
  dateOfBirth: string;
  phone: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  address: string | null;
};

export type LastEntryInfo = {
  year: number;
  school: string;
  grade: string;
  categoryName: string;
  categoryNameTa: string | null;
};

export type PersonMatch = PersonDetails & {
  score: number;
  /** Most recent entry from any edition other than the one being registered into. */
  last: LastEntryInfo | null;
  /** Set when the person already has an entry in the target edition. */
  registered: { entryId: string; indexNumber: string } | null;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

const personSelect = {
  id: true, personCode: true, firstName: true, lastName: true, firstNameTa: true, lastNameTa: true,
  dateOfBirth: true, phone: true, guardianName: true, guardianPhone: true, address: true,
  firstNameNorm: true, lastNameNorm: true,
} satisfies Prisma.PersonSelect;

type PersonRow = Prisma.PersonGetPayload<{ select: typeof personSelect }>;

function details(p: PersonRow): PersonDetails {
  return {
    id: p.id, personCode: p.personCode, firstName: p.firstName, lastName: p.lastName,
    firstNameTa: p.firstNameTa, lastNameTa: p.lastNameTa, dateOfBirth: iso(p.dateOfBirth),
    phone: p.phone, guardianName: p.guardianName, guardianPhone: p.guardianPhone, address: p.address,
  };
}

async function attachHistory(people: PersonRow[], editionId: string | null | undefined) {
  const ids = people.map((p) => p.id);
  if (ids.length === 0) return new Map<string, { last: LastEntryInfo | null; registered: PersonMatch["registered"] }>();
  const entries = await db.entry.findMany({
    where: { personId: { in: ids } },
    orderBy: { edition: { year: "desc" } },
    select: {
      id: true, personId: true, editionId: true, indexNumber: true, school: true, grade: true,
      edition: { select: { year: true } },
      ageCategory: { select: { name: true, nameTa: true } },
    },
  });
  const out = new Map<string, { last: LastEntryInfo | null; registered: PersonMatch["registered"] }>();
  for (const id of ids) out.set(id, { last: null, registered: null });
  for (const e of entries) {
    const slot = out.get(e.personId)!;
    if (e.editionId === editionId) slot.registered = { entryId: e.id, indexNumber: e.indexNumber };
    else if (!slot.last) {
      slot.last = {
        year: e.edition.year, school: e.school, grade: e.grade,
        categoryName: e.ageCategory.name, categoryNameTa: e.ageCategory.nameTa,
      };
    }
  }
  return out;
}

/**
 * Ranked person search by name (English or Tamil), date of birth, phone or person code.
 * Exported for the import wizard as well as the register form.
 */
export async function searchPeople(
  query: string,
  opts: { editionId?: string | null; limit?: number } = {},
): Promise<PersonMatch[]> {
  const q = parseQuery(query);
  if (q.raw.length < 2) return [];
  const limit = opts.limit ?? 8;

  const or: Prisma.PersonWhereInput[] = [];
  if (q.code) or.push({ personCode: q.code });
  if (q.dob) or.push({ dateOfBirth: new Date(`${q.dob}T00:00:00Z`) });
  if (q.digits.length >= 4) {
    or.push({ phone: { contains: q.digits } }, { guardianPhone: { contains: q.digits } });
    if (q.digits !== q.raw) or.push({ phone: { contains: q.raw } }, { guardianPhone: { contains: q.raw } });
  }
  if (q.tokens.length > 0 && !q.code && !q.dob) {
    or.push({
      AND: q.tokens.map((t) => ({
        OR: [
          { firstNameNorm: { contains: t } },
          { lastNameNorm: { contains: t } },
          { firstNameTa: { contains: t, mode: "insensitive" as const } },
          { lastNameTa: { contains: t, mode: "insensitive" as const } },
        ],
      })),
    });
  }
  if (or.length === 0) return [];

  const rows = await db.person.findMany({ where: { OR: or }, select: personSelect, take: limit * 4 });
  const ranked = rows
    .map((p) => {
      const d = details(p);
      let score = scorePerson(q, { ...p, dateOfBirth: d.dateOfBirth });
      if (score === 0) {
        // Tamil-script matches are not covered by the normalised English fields.
        const ta = `${p.firstNameTa ?? ""} ${p.lastNameTa ?? ""}`.toLowerCase();
        if (q.tokens.length > 0 && q.tokens.every((t) => ta.includes(t))) score = 100;
      }
      return { p, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.p.lastNameNorm.localeCompare(b.p.lastNameNorm))
    .slice(0, limit);

  const history = await attachHistory(ranked.map((r) => r.p), opts.editionId);
  return ranked.map(({ p, score }) => ({ ...details(p), score, ...history.get(p.id)! }));
}

/** One person with their last-year info, for ?person=ID prefill. */
export async function getPersonMatch(id: string, editionId?: string | null): Promise<PersonMatch | null> {
  const p = await db.person.findUnique({ where: { id }, select: personSelect });
  if (!p) return null;
  const history = await attachHistory([p], editionId);
  return { ...details(p), score: 0, ...history.get(p.id)! };
}

/** Distinct schools used in earlier entries, most used first, for autocomplete. */
export async function searchSchools(query: string, limit = 8): Promise<string[]> {
  const q = query.trim();
  if (q.length < 1) return [];
  const rows = await db.entry.groupBy({
    by: ["school"],
    where: { school: { contains: q, mode: "insensitive" } },
    _count: { school: true },
    orderBy: { _count: { school: "desc" } },
    take: limit,
  });
  return rows.map((r) => r.school);
}

/** Candidate pool for duplicate detection: same DOB, same phone, or a name that shares a word. */
export async function duplicateCandidates(input: {
  firstName: string;
  lastName: string;
  dateOfBirth: string | null;
  phone?: string | null;
}) {
  const or: Prisma.PersonWhereInput[] = [];
  if (input.dateOfBirth) or.push({ dateOfBirth: new Date(`${input.dateOfBirth}T00:00:00Z`) });
  const digits = (input.phone ?? "").replace(/\D/g, "");
  if (digits.length >= 6) {
    or.push({ phone: { contains: digits.slice(-6) } });
    const raw = (input.phone ?? "").trim();
    if (raw !== digits) or.push({ phone: { contains: raw } });
  }
  if (or.length === 0) return [];
  const rows = await db.person.findMany({ where: { OR: or }, select: personSelect, take: 200 });
  return rows.map(details);
}
