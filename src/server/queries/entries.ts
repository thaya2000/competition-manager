import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { isFirstRoundSeated } from "@/domain/entryRules";

export const PAGE_SIZE = 25;

export type EntryFilters = {
  q: string;
  category: string;
  competition: string;
  school: string;
  status: "" | "REGISTERED" | "WITHDRAWN";
  source: "" | "MANUAL" | "IMPORT" | "ONLINE";
  page: number;
};

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseEntryFilters(sp: Raw): EntryFilters {
  const status = one(sp.status);
  const source = one(sp.source);
  return {
    q: one(sp.q).trim().slice(0, 100),
    category: one(sp.category),
    competition: one(sp.competition),
    school: one(sp.school).trim().slice(0, 100),
    status: status === "REGISTERED" || status === "WITHDRAWN" ? status : "",
    source: source === "MANUAL" || source === "IMPORT" || source === "ONLINE" ? source : "",
    page: Math.max(1, parseInt(one(sp.page), 10) || 1),
  };
}

export function buildEntryWhere(editionId: string, f: EntryFilters): Prisma.EntryWhereInput {
  const and: Prisma.EntryWhereInput[] = [];
  if (f.q) {
    const contains = { contains: f.q, mode: "insensitive" as const };
    and.push({
      OR: [
        { indexNumber: contains },
        { person: { firstName: contains } },
        { person: { lastName: contains } },
        { person: { personCode: contains } },
        { person: { firstNameTa: contains } },
        { person: { lastNameTa: contains } },
      ],
    });
  }
  if (f.competition) and.push({ participations: { some: { competitionId: f.competition, withdrawn: false } } });
  if (f.school) and.push({ school: { contains: f.school, mode: "insensitive" } });
  return {
    editionId,
    ...(f.category ? { ageCategoryId: f.category } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.source ? { source: f.source } : {}),
    ...(and.length ? { AND: and } : {}),
  };
}

const rowInclude = {
  person: { select: { id: true, personCode: true, firstName: true, lastName: true, firstNameTa: true, lastNameTa: true } },
  ageCategory: { select: { id: true, code: true, name: true, nameTa: true } },
  participations: {
    where: { withdrawn: false },
    select: { competition: { select: { id: true, code: true, name: true, nameTa: true, sortOrder: true } } },
  },
} satisfies Prisma.EntryInclude;

export async function listEntries(editionId: string, f: EntryFilters) {
  const where = buildEntryWhere(editionId, f);
  const [total, rows] = await Promise.all([
    db.entry.count({ where }),
    db.entry.findMany({
      where,
      include: rowInclude,
      orderBy: [{ ageCategory: { sortOrder: "asc" } }, { indexSeq: "asc" }],
      skip: (f.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);
  return { total, rows, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}
export type EntryRow = Awaited<ReturnType<typeof listEntries>>["rows"][number];

export async function entryFilterOptions(editionId: string) {
  const [categories, schools] = await Promise.all([
    db.ageCategory.findMany({
      where: { editionId },
      orderBy: { sortOrder: "asc" },
      select: { id: true, code: true, name: true, nameTa: true, competitions: { orderBy: { sortOrder: "asc" }, select: { id: true, name: true, nameTa: true } } },
    }),
    db.entry.findMany({ where: { editionId }, distinct: ["school"], select: { school: true }, orderBy: { school: "asc" }, take: 500 }),
  ]);
  return { categories, schools: schools.map((s) => s.school).filter(Boolean) };
}

/** All matching rows for export (no pagination). */
export async function exportEntries(editionId: string, f: EntryFilters) {
  return db.entry.findMany({
    where: buildEntryWhere(editionId, f),
    include: {
      person: true,
      ageCategory: true,
      participations: { where: { withdrawn: false }, include: { competition: true } },
    },
    orderBy: [{ ageCategory: { sortOrder: "asc" } }, { indexSeq: "asc" }],
  });
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Everything the side sheet needs (staff only: includes DOB and phone). */
export async function getEntryDetail(entryId: string) {
  const entry = await db.entry.findUnique({
    where: { id: entryId },
    include: {
      person: true,
      ageCategory: true,
      participations: true,
    },
  });
  if (!entry) return null;
  const categories = await db.ageCategory.findMany({
    where: { editionId: entry.editionId },
    orderBy: { sortOrder: "asc" },
    select: { id: true, code: true, name: true, nameTa: true, competitions: { orderBy: { sortOrder: "asc" }, select: { id: true, name: true, nameTa: true, rounds: { select: { sequence: true, status: true } } } } },
  });
  const seatedByCompetition: Record<string, boolean> = {};
  for (const c of categories) for (const comp of c.competitions) seatedByCompetition[comp.id] = isFirstRoundSeated(comp.rounds);
  return {
    id: entry.id,
    editionId: entry.editionId,
    indexNumber: entry.indexNumber,
    status: entry.status,
    source: entry.source,
    school: entry.school,
    grade: entry.grade,
    notes: entry.notes ?? "",
    certificateLocale: entry.certificateLocale,
    ageCategoryId: entry.ageCategoryId,
    createdAt: entry.createdAt.toISOString(),
    person: {
      id: entry.person.id,
      personCode: entry.person.personCode,
      firstName: entry.person.firstName,
      lastName: entry.person.lastName,
      firstNameTa: entry.person.firstNameTa,
      lastNameTa: entry.person.lastNameTa,
      dateOfBirth: iso(entry.person.dateOfBirth),
      phone: entry.person.phone,
    },
    competitionIds: entry.participations.filter((p) => !p.withdrawn).map((p) => p.competitionId),
    categories: categories.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      nameTa: c.nameTa,
      competitions: c.competitions.map((x) => ({ id: x.id, name: x.name, nameTa: x.nameTa })),
    })),
    seatedByCompetition,
  };
}
export type EntryDetail = NonNullable<Awaited<ReturnType<typeof getEntryDetail>>>;
