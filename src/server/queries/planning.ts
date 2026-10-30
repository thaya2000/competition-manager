import type { Prisma } from "@prisma/client";
import { getRoundLabel } from "@/lib/i18n/round-label-server";
import { db } from "@/lib/db";
import { localized } from "@/lib/i18n/localized";

type Client = Prisma.TransactionClient | typeof db;
export type Format = "SINGLE" | "HEATS_FINAL";

/** open: all rounds still DRAFT. seated: seated but no marks yet (edits need a reason). frozen: marking started. */
export type PlanLock = "open" | "seated" | "frozen";

export function planLockState(rounds: readonly { status: string }[]): PlanLock {
  if (rounds.some((r) => r.status === "MARKING" || r.status === "LOCKED" || r.status === "PUBLISHED")) return "frozen";
  if (rounds.some((r) => r.status === "SEATED")) return "seated";
  return "open";
}

export function suggestFormat(count: number, threshold: number): Format {
  return count > threshold ? "HEATS_FINAL" : "SINGLE";
}

const LIVE_PARTICIPATION = (editionId: string): Prisma.ParticipationWhereInput => ({
  withdrawn: false,
  entry: { editionId, status: "REGISTERED" },
});

// ───────────── Counts matrix ─────────────

export type CountCell = {
  competitionId: string;
  count: number;
  format: Format | null;
  suggested: Format;
  roundCount: number;
};

export type CountsMatrix = {
  threshold: number;
  columns: { code: string; name: string }[];
  rows: { id: string; code: string; name: string; cells: Record<string, CountCell | undefined>; total: number }[];
  colTotals: Record<string, number>;
  grandTotal: number;
  max: number;
};

export async function getCountsMatrix(edition: { id: string; formatThreshold: number }, locale: string): Promise<CountsMatrix> {
  const [cats, groups] = await Promise.all([
    db.ageCategory.findMany({
      where: { editionId: edition.id },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
      include: {
        competitions: {
          orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
          include: { rounds: { select: { id: true } } },
        },
      },
    }),
    db.participation.groupBy({
      by: ["competitionId"],
      where: LIVE_PARTICIPATION(edition.id),
      _count: { _all: true },
    }),
  ]);
  const counts = new Map(groups.map((g) => [g.competitionId, g._count._all]));
  const columns: CountsMatrix["columns"] = [];
  const seen = new Set<string>();
  const colTotals: Record<string, number> = {};
  let grandTotal = 0;
  let max = 0;
  const rows: CountsMatrix["rows"] = cats.map((c) => {
    const cells: Record<string, CountCell | undefined> = {};
    let total = 0;
    for (const comp of c.competitions) {
      if (!seen.has(comp.code)) {
        seen.add(comp.code);
        columns.push({ code: comp.code, name: localized(locale, comp.name, comp.nameTa) });
      }
      const count = counts.get(comp.id) ?? 0;
      cells[comp.code] = {
        competitionId: comp.id,
        count,
        format: comp.format,
        suggested: suggestFormat(count, edition.formatThreshold),
        roundCount: comp.rounds.length,
      };
      total += count;
      colTotals[comp.code] = (colTotals[comp.code] ?? 0) + count;
      max = Math.max(max, count);
    }
    grandTotal += total;
    return { id: c.id, code: c.code, name: localized(locale, c.name, c.nameTa), cells, total };
  });
  return { threshold: edition.formatThreshold, columns, rows, colTotals, grandTotal, max };
}

// ───────────── Round planner ─────────────

export type PlannerParticipant = {
  id: string; // participation id
  indexNumber: string;
  indexSeq: number;
  school: string;
  name: string;
};

export type PlannerRound = {
  id: string;
  stage: "SINGLE" | "HEAT" | "FINAL";
  label: string;
  sequence: number;
  status: string;
  advanceCount: number | null;
  roomName: string | null;
  participationIds: string[];
};

export type PlannerData = {
  competition: {
    id: string;
    code: string;
    name: string;
    format: Format | null;
    advancePerHeat: number | null;
    category: { id: string; name: string };
    editionId: string;
  };
  threshold: number;
  participants: PlannerParticipant[];
  rounds: PlannerRound[];
};

export async function getPlannerData(competitionId: string, locale: string): Promise<PlannerData | null> {
  const roundLabel = await getRoundLabel();
  const comp = await db.competition.findUnique({
    where: { id: competitionId },
    include: {
      ageCategory: { include: { edition: true } },
      rounds: {
        orderBy: { sequence: "asc" },
        include: { room: true, seats: { orderBy: { seatNumber: "asc" }, select: { participationId: true } } },
      },
    },
  });
  if (!comp) return null;
  const edition = comp.ageCategory.edition;
  const parts = await db.participation.findMany({
    where: { competitionId, ...LIVE_PARTICIPATION(edition.id) },
    include: { entry: { include: { person: true } } },
  });
  const participants: PlannerParticipant[] = parts
    .map((p) => ({
      id: p.id,
      indexNumber: p.entry.indexNumber,
      indexSeq: p.entry.indexSeq,
      school: p.entry.school,
      name: personName(p.entry.person, locale),
    }))
    .sort((a, b) => a.indexSeq - b.indexSeq || a.indexNumber.localeCompare(b.indexNumber));
  return {
    competition: {
      id: comp.id,
      code: comp.code,
      name: localized(locale, comp.name, comp.nameTa),
      format: comp.format,
      advancePerHeat: comp.advancePerHeat,
      category: { id: comp.ageCategory.id, name: localized(locale, comp.ageCategory.name, comp.ageCategory.nameTa) },
      editionId: edition.id,
    },
    threshold: edition.formatThreshold,
    participants,
    rounds: comp.rounds.map((r) => ({
      id: r.id,
      stage: r.stage,
      label: roundLabel(r),
      sequence: r.sequence,
      status: r.status,
      advanceCount: r.advanceCount,
      roomName: r.room?.name ?? null,
      participationIds: r.seats.map((s) => s.participationId),
    })),
  };
}

export function personName(
  p: { firstName: string; lastName: string; firstNameTa: string | null; lastNameTa: string | null },
  locale: string,
) {
  return `${localized(locale, p.firstName, p.firstNameTa)} ${localized(locale, p.lastName, p.lastNameTa)}`.trim();
}

// ───────────── Advancement input ─────────────

export type HeatEntry = {
  seatId: string;
  participationId: string;
  indexNumber: string;
  indexSeq: number;
  school: string;
  name: string;
  score: number | null;
  present: boolean;
};

export type HeatBlock = {
  roundId: string;
  label: string;
  sequence: number;
  status: string;
  advanceCount: number | null;
  entries: HeatEntry[];
};

/** Heat rounds with each seat's average (RoundResult) and attendance. Works inside a transaction. */
export async function loadHeatBlocks(client: Client, competitionId: string, locale = "en"): Promise<HeatBlock[]> {
  const roundLabel = await getRoundLabel(locale);
  const rounds = await client.round.findMany({
    where: { competitionId, stage: "HEAT" },
    orderBy: { sequence: "asc" },
    include: {
      seats: {
        orderBy: { seatNumber: "asc" },
        include: { result: true, participation: { include: { entry: { include: { person: true } } } } },
      },
    },
  });
  return rounds.map((r) => ({
    roundId: r.id,
    label: roundLabel(r),
    sequence: r.sequence,
    status: r.status,
    advanceCount: r.advanceCount,
    entries: r.seats.map((s) => ({
      seatId: s.id,
      participationId: s.participationId,
      indexNumber: s.participation.entry.indexNumber,
      indexSeq: s.participation.entry.indexSeq,
      school: s.participation.entry.school,
      name: personName(s.participation.entry.person, locale),
      score: s.result ? Number(s.result.average) : null,
      present: s.attendance !== "ABSENT",
    })),
  }));
}

export function heatsAllLocked(heats: readonly { status: string }[]): boolean {
  return heats.length > 0 && heats.every((h) => h.status === "LOCKED" || h.status === "PUBLISHED");
}

// ───────────── Rounds list ─────────────

export type RoundRow = {
  id: string;
  competitionId: string;
  competitionName: string;
  categoryName: string;
  stage: "SINGLE" | "HEAT" | "FINAL";
  label: string;
  status: string;
  seatCount: number;
  roomName: string | null;
  scheduledAt: Date | null;
  needsReview: boolean;
};

export async function getRoundRows(editionId: string, locale: string): Promise<RoundRow[]> {
  const roundLabel = await getRoundLabel();
  const rounds = await db.round.findMany({
    where: { competition: { ageCategory: { editionId } } },
    include: {
      room: true,
      _count: { select: { seats: true } },
      competition: { include: { ageCategory: true } },
    },
  });
  return rounds
    .sort(
      (a, b) =>
        a.competition.ageCategory.sortOrder - b.competition.ageCategory.sortOrder ||
        a.competition.sortOrder - b.competition.sortOrder ||
        a.sequence - b.sequence,
    )
    .map((r) => ({
      id: r.id,
      competitionId: r.competitionId,
      competitionName: localized(locale, r.competition.name, r.competition.nameTa),
      categoryName: localized(locale, r.competition.ageCategory.name, r.competition.ageCategory.nameTa),
      stage: r.stage,
      label: roundLabel(r),
      status: r.status,
      seatCount: r._count.seats,
      roomName: r.room?.name ?? null,
      scheduledAt: r.scheduledAt,
      needsReview: r.needsReview,
    }));
}
