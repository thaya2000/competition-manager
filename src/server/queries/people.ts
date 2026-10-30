import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRoundLabel } from "@/lib/i18n/round-label-server";
import { mergeConflicts } from "@/domain/entryRules";

export const PEOPLE_PAGE_SIZE = 25;
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function personWhere(q: string): Prisma.PersonWhereInput {
  const s = q.trim();
  if (!s) return {};
  const contains = { contains: s, mode: "insensitive" as const };
  const parts = s.split(/\s+/);
  const or: Prisma.PersonWhereInput[] = [
    { personCode: contains },
    { phone: { contains: s.replace(/\s/g, "") } },
    { firstName: contains }, { lastName: contains }, { firstNameTa: contains }, { lastNameTa: contains },
  ];
  if (parts.length > 1) or.push({ AND: parts.map((p) => ({ OR: [{ firstName: { contains: p, mode: "insensitive" as const } }, { lastName: { contains: p, mode: "insensitive" as const } }] })) });
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) or.push({ dateOfBirth: new Date(s) });
  return { OR: or };
}

export async function listPeople(q: string, page: number) {
  const where = personWhere(q);
  const [total, rows] = await Promise.all([
    db.person.count({ where }),
    db.person.findMany({
      where,
      orderBy: [{ lastNameNorm: "asc" }, { firstNameNorm: "asc" }],
      skip: (page - 1) * PEOPLE_PAGE_SIZE,
      take: PEOPLE_PAGE_SIZE,
      select: {
        id: true, personCode: true, firstName: true, lastName: true, firstNameTa: true, lastNameTa: true, dateOfBirth: true, phone: true,
        entries: { select: { school: true, status: true, edition: { select: { year: true } } }, orderBy: { edition: { year: "desc" } } },
      },
    }),
  ]);
  return {
    total,
    pageCount: Math.max(1, Math.ceil(total / PEOPLE_PAGE_SIZE)),
    rows: rows.map((p) => {
      const active = p.entries.filter((e) => e.status === "REGISTERED");
      return {
        id: p.id, personCode: p.personCode, firstName: p.firstName, lastName: p.lastName, firstNameTa: p.firstNameTa, lastNameTa: p.lastNameTa,
        dateOfBirth: iso(p.dateOfBirth), phone: p.phone,
        lastSchool: p.entries[0]?.school ?? null,
        years: [...new Set(active.map((e) => e.edition.year))],
      };
    }),
  };
}
export type PersonRow = Awaited<ReturnType<typeof listPeople>>["rows"][number];

export async function getPersonProfile(id: string) {
  const roundLabel = await getRoundLabel();
  const p = await db.person.findUnique({
    where: { id },
    include: {
      entries: {
        orderBy: { edition: { year: "desc" } },
        include: {
          edition: { select: { id: true, year: true, name: true, nameTa: true } },
          ageCategory: { select: { code: true, name: true, nameTa: true } },
          certificates: { select: { id: true, serial: true, kind: true, place: true, participationId: true } },
          participations: {
            include: {
              competition: { select: { id: true, name: true, nameTa: true } },
              award: { select: { place: true } },
              seats: {
                select: { round: { select: { stage: true, sequence: true, status: true } }, result: { select: { rank: true, average: true } } },
              },
            },
          },
        },
      },
    },
  });
  if (!p) return null;
  return {
    id: p.id, personCode: p.personCode, firstName: p.firstName, lastName: p.lastName, firstNameTa: p.firstNameTa, lastNameTa: p.lastNameTa,
    dateOfBirth: iso(p.dateOfBirth), phone: p.phone, email: p.email, address: p.address, guardianName: p.guardianName, guardianPhone: p.guardianPhone, notes: p.notes,
    entries: p.entries.map((e) => ({
      id: e.id, indexNumber: e.indexNumber, school: e.school, grade: e.grade, status: e.status,
      edition: e.edition, category: e.ageCategory,
      certificates: e.certificates,
      competitions: e.participations.map((pt) => {
        // Furthest round with a computed result.
        const last = pt.seats.filter((s) => s.result).sort((a, b) => b.round.sequence - a.round.sequence)[0];
        return {
          id: pt.id, withdrawn: pt.withdrawn, competition: pt.competition,
          place: pt.award?.place ?? null,
          result: last ? { round: roundLabel(last.round), rank: last.result!.rank, average: Number(last.result!.average) } : null,
        };
      }),
    })),
  };
}
export type PersonProfile = NonNullable<Awaited<ReturnType<typeof getPersonProfile>>>;

export async function searchPeopleBasic(q: string, limit = 8) {
  const rows = await db.person.findMany({
    where: personWhere(q), take: limit, orderBy: [{ lastNameNorm: "asc" }],
    select: { id: true, personCode: true, firstName: true, lastName: true, firstNameTa: true, lastNameTa: true, dateOfBirth: true, _count: { select: { entries: true } } },
  });
  return rows.map((p) => ({ id: p.id, personCode: p.personCode, firstName: p.firstName, lastName: p.lastName, firstNameTa: p.firstNameTa, lastNameTa: p.lastNameTa, dateOfBirth: iso(p.dateOfBirth), entryCount: p._count.entries }));
}

/** Merge preview: what moves, and whether it is refused. */
export async function previewMerge(keepId: string, removeId: string) {
  if (keepId === removeId) return { error: "same" as const };
  const [keep, remove] = await Promise.all(
    [keepId, removeId].map((id) =>
      db.person.findUnique({
        where: { id },
        include: { entries: { include: { edition: { select: { year: true } }, ageCategory: { select: { code: true } } }, orderBy: { edition: { year: "desc" } } } },
      }),
    ),
  );
  if (!keep || !remove) return { error: "missing" as const };
  const conflictIds = mergeConflicts(keep.entries, remove.entries);
  const brief = (p: typeof keep) => ({
    id: p.id, personCode: p.personCode, firstName: p.firstName, lastName: p.lastName, firstNameTa: p.firstNameTa, lastNameTa: p.lastNameTa,
    dateOfBirth: iso(p.dateOfBirth), phone: p.phone, email: p.email,
    entries: p.entries.map((e) => ({ id: e.id, year: e.edition.year, editionId: e.editionId, indexNumber: e.indexNumber, school: e.school, category: e.ageCategory.code, status: e.status })),
  });
  return {
    error: null,
    keep: brief(keep),
    remove: brief(remove),
    conflictYears: remove.entries.filter((e) => conflictIds.includes(e.editionId)).map((e) => e.edition.year),
  };
}

export async function personBrief(id: string) {
  const p = await db.person.findUnique({
    where: { id },
    select: { id: true, personCode: true, firstName: true, lastName: true, firstNameTa: true, lastNameTa: true, dateOfBirth: true, _count: { select: { entries: true } } },
  });
  return p ? { id: p.id, personCode: p.personCode, firstName: p.firstName, lastName: p.lastName, firstNameTa: p.firstNameTa, lastNameTa: p.lastNameTa, dateOfBirth: iso(p.dateOfBirth), entryCount: p._count.entries } : null;
}
export type PersonBrief = NonNullable<Awaited<ReturnType<typeof personBrief>>>;
