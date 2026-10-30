import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { SchemeUsage } from "@/components/schemes/schema";

type Client = Prisma.TransactionClient | typeof db;

const hasMarks = { OR: [{ sheets: { some: {} } }, { seats: { some: { marks: { some: {} } } } }] } satisfies Prisma.RoundWhereInput;

/** Which competitions/rounds use a scheme and which of them already have marks or sheets (those cannot be repointed). */
export async function schemeUsage(c: Client, schemeId: string) {
  const [comps, overrides] = await Promise.all([
    c.competition.findMany({
      where: { markingSchemeId: schemeId },
      select: { id: true, rounds: { where: { schemeOverrideId: null, ...hasMarks }, select: { id: true } } },
    }),
    c.round.findMany({ where: { schemeOverrideId: schemeId }, select: { id: true, sheets: { select: { id: true }, take: 1 }, seats: { where: { marks: { some: {} } }, select: { id: true }, take: 1 } } }),
  ]);
  const lockedCompetitionIds = comps.filter((x) => x.rounds.length > 0).map((x) => x.id);
  const freeCompetitionIds = comps.filter((x) => x.rounds.length === 0).map((x) => x.id);
  const lockedRoundIds = overrides.filter((r) => r.sheets.length > 0 || r.seats.length > 0).map((r) => r.id);
  const freeRoundIds = overrides.filter((r) => r.sheets.length === 0 && r.seats.length === 0).map((r) => r.id);
  const usage: SchemeUsage = {
    competitions: comps.length,
    lockedCompetitions: lockedCompetitionIds.length,
    lockedRounds: lockedRoundIds.length,
  };
  return { usage, lockedCompetitionIds, freeCompetitionIds, lockedRoundIds, freeRoundIds, overrideRounds: overrides.length };
}

export type SchemeListItem = {
  id: string;
  name: string;
  nameTa: string | null;
  criteriaCount: number;
  total: number;
  competitions: number;
  rounds: number;
  locked: boolean;
};

export async function listSchemes(editionId: string): Promise<SchemeListItem[]> {
  const rows = await db.markingScheme.findMany({
    where: { editionId },
    orderBy: { name: "asc" },
    include: {
      criteria: { select: { maxMarks: true } },
      _count: { select: { competitions: true, rounds: true } },
    },
  });
  const locked = await Promise.all(rows.map((r) => schemeUsage(db, r.id).then((u) => u.usage.lockedCompetitions + u.usage.lockedRounds > 0)));
  return rows.map((r, i) => ({
    id: r.id,
    name: r.name,
    nameTa: r.nameTa,
    criteriaCount: r.criteria.length,
    total: r.criteria.reduce((a, c) => a + Math.round(Number(c.maxMarks) * 100), 0) / 100,
    competitions: r._count.competitions,
    rounds: r._count.rounds,
    locked: locked[i],
  }));
}

export type SchemeDetail = {
  id: string;
  editionId: string;
  name: string;
  nameTa: string;
  criteria: { id: string; name: string; nameTa: string; description: string; maxMarks: number; step: number }[];
  usage: SchemeUsage;
};

export async function getScheme(id: string): Promise<SchemeDetail | null> {
  const s = await db.markingScheme.findUnique({ where: { id }, include: { criteria: { orderBy: { sortOrder: "asc" } } } });
  if (!s) return null;
  const { usage } = await schemeUsage(db, id);
  return {
    id: s.id,
    editionId: s.editionId,
    name: s.name,
    nameTa: s.nameTa ?? "",
    criteria: s.criteria.map((c) => ({
      id: c.id,
      name: c.name,
      nameTa: c.nameTa ?? "",
      description: c.description ?? "",
      maxMarks: Number(c.maxMarks),
      step: Number(c.step),
    })),
    usage,
  };
}
