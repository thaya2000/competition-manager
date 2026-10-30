import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";

export async function listEditions() {
  const rows = await db.edition.findMany({
    orderBy: { year: "desc" },
    include: { _count: { select: { ageCategories: true, entries: true, rooms: true, markingSchemes: true } } },
  });
  return rows;
}
export type EditionRow = Awaited<ReturnType<typeof listEditions>>[number];

export async function getEdition(id: string) {
  return db.edition.findUnique({ where: { id } });
}

/** Competitions-per-category tree with participant counts (non-withdrawn, registered entries). */
export async function getCategoryTree(editionId: string) {
  const cats = await db.ageCategory.findMany({
    where: { editionId },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    include: {
      _count: { select: { entries: true } },
      competitions: {
        orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
        include: { markingScheme: { select: { id: true, name: true, nameTa: true } } },
      },
    },
  });
  const compIds = cats.flatMap((c) => c.competitions.map((x) => x.id));
  const counts = compIds.length
    ? await db.participation.groupBy({
        by: ["competitionId"],
        where: { competitionId: { in: compIds }, withdrawn: false, entry: { status: "REGISTERED" } },
        _count: { _all: true },
      })
    : [];
  const byComp = new Map(counts.map((c) => [c.competitionId, c._count._all]));
  return cats.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    nameTa: c.nameTa,
    description: c.description,
    entryCount: c._count.entries,
    competitions: c.competitions.map((x) => ({
      id: x.id,
      code: x.code,
      name: x.name,
      nameTa: x.nameTa,
      description: x.description,
      format: x.format,
      winnerPlaces: x.winnerPlaces,
      defaultJudges: x.defaultJudges,
      markingScheme: x.markingScheme,
      participants: byComp.get(x.id) ?? 0,
    })),
  }));
}
export type CategoryNode = Awaited<ReturnType<typeof getCategoryTree>>[number];
export type CompetitionNode = CategoryNode["competitions"][number];

export async function listSchemeOptions(editionId: string) {
  return db.markingScheme.findMany({ where: { editionId }, orderBy: { name: "asc" }, select: { id: true, name: true, nameTa: true } });
}

export async function listRooms(editionId: string) {
  const rooms = await db.room.findMany({
    where: { editionId },
    orderBy: [{ building: "asc" }, { name: "asc" }],
    include: { _count: { select: { rounds: true } } },
  });
  return rooms.map((r) => ({ id: r.id, name: r.name, building: r.building, capacity: r.capacity, notes: r.notes, roundCount: r._count.rounds }));
}
export type RoomRow = Awaited<ReturnType<typeof listRooms>>[number];

/** Source editions available for cloning (any other edition, newest first) with what they contain. */
export async function listCloneSources(excludeId?: string) {
  const rows = await db.edition.findMany({
    where: excludeId ? { id: { not: excludeId } } : undefined,
    orderBy: { year: "desc" },
    include: {
      _count: { select: { markingSchemes: true, rooms: true, certificateTemplates: true, ageCategories: true } },
      ageCategories: { select: { _count: { select: { competitions: true } } } },
    },
  });
  return rows.map((e) => ({
    id: e.id,
    year: e.year,
    name: e.name,
    nameTa: e.nameTa,
    counts: {
      categories: e._count.ageCategories,
      competitions: e.ageCategories.reduce((n, c) => n + c._count.competitions, 0),
      schemes: e._count.markingSchemes,
      rooms: e._count.rooms,
      templates: e._count.certificateTemplates,
    },
  }));
}
export type CloneSource = Awaited<ReturnType<typeof listCloneSources>>[number];

/** Page guard: signed in and allowed to configure the edition (data-entry users are redirected). */
export async function requireSetupUser() {
  const user = await requireUser();
  if (!can(user, "setup.manage")) redirect("/dashboard");
  return user;
}
