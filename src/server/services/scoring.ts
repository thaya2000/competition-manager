import type { Prisma } from "@prisma/client";
import { sheetCompleteness } from "@/domain";

export type Tx = Prisma.TransactionClient;

export type RoundCriterion = {
  id: string;
  name: string;
  nameTa: string | null;
  maxMarks: number;
  step: number;
  sortOrder: number;
};

/** Criteria of a round: the scheme override if set, else the competition's scheme. */
export async function roundCriteria(tx: Tx, roundId: string): Promise<RoundCriterion[]> {
  const round = await tx.round.findUniqueOrThrow({
    where: { id: roundId },
    select: { schemeOverrideId: true, competition: { select: { markingSchemeId: true } } },
  });
  const schemeId = round.schemeOverrideId ?? round.competition.markingSchemeId;
  const rows = await tx.criterion.findMany({ where: { schemeId }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    nameTa: c.nameTa,
    maxMarks: Number(c.maxMarks),
    step: Number(c.step),
    sortOrder: c.sortOrder,
  }));
}

/** Seats that still need marks on a sheet: present seats missing at least one criterion. */
export async function sheetGaps(tx: Tx, sheetId: string, roundId: string) {
  const [criteria, seats, marks] = await Promise.all([
    roundCriteria(tx, roundId),
    tx.roundSeat.findMany({ where: { roundId }, select: { id: true, attendance: true } }),
    tx.mark.findMany({ where: { sheetId }, select: { seatId: true, criterionId: true, value: true } }),
  ]);
  const byseat: Record<string, Record<string, number>> = {};
  for (const m of marks) (byseat[m.seatId] ??= {})[m.criterionId] = Number(m.value);
  const present = seats.filter((s) => s.attendance === "PRESENT").map((s) => s.id);
  const undecided = seats.filter((s) => s.attendance === "UNKNOWN").length;
  const completeness = sheetCompleteness(present, criteria.map((c) => c.id), byseat);
  return { completeness, undecided, presentCount: present.length };
}

/** Round statuses in which marks may be typed or sheets submitted. */
export const MARKING_STATUSES = ["SEATED", "MARKING"] as const;
