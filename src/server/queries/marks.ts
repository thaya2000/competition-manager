import { judgeTotal } from "@/domain";
import { getRoundLabel } from "@/lib/i18n/round-label-server";
import { db } from "@/lib/db";
import { localized } from "@/lib/i18n/localized";
import { roundCriteria } from "@/server/services/scoring";

export type MarkableRound = {
  id: string;
  label: string;
  stage: string;
  status: string;
  markSource: "PAPER" | "DIGITAL";
  competition: string;
  category: string;
  categorySort: number;
  competitionSort: number;
  sequence: number;
  seats: number;
  judges: number;
  submitted: number;
  roomName: string | null;
};

/** Rounds that have been seated and can receive (or already have) marks. */
export async function listMarkableRounds(editionId: string, locale: string): Promise<MarkableRound[]> {
  const roundLabel = await getRoundLabel();
  const rounds = await db.round.findMany({
    where: { competition: { ageCategory: { editionId } }, status: { in: ["SEATED", "MARKING", "LOCKED", "PUBLISHED"] } },
    include: {
      competition: { include: { ageCategory: true } },
      room: { select: { name: true } },
      _count: { select: { seats: true, judges: true } },
      sheets: { where: { status: "SUBMITTED" }, select: { id: true } },
    },
  });
  return rounds
    .map((r) => ({
      id: r.id,
      label: roundLabel(r),
      stage: r.stage,
      status: r.status,
      markSource: r.markSource,
      competition: localized(locale, r.competition.name, r.competition.nameTa),
      category: localized(locale, r.competition.ageCategory.name, r.competition.ageCategory.nameTa),
      categorySort: r.competition.ageCategory.sortOrder,
      competitionSort: r.competition.sortOrder,
      sequence: r.sequence,
      seats: r._count.seats,
      judges: r._count.judges,
      submitted: r.sheets.length,
      roomName: r.room?.name ?? null,
    }))
    .sort((a, b) => a.categorySort - b.categorySort || a.competitionSort - b.competitionSort || a.sequence - b.sequence);
}

export type SheetData = {
  round: {
    id: string; label: string; stage: string; status: string; markSource: "PAPER" | "DIGITAL";
    competition: string; category: string; lockReason: string | null; approved: boolean; hasAdvancement: boolean;
  };
  slots: { slot: number; judgeId: string; judgeName: string; submitted: boolean }[];
  judgeId: string | null;
  sheet: { status: "DRAFT" | "SUBMITTED"; submittedAt: string | null } | null;
  criteria: { id: string; name: string; max: number; step: number }[];
  rows: {
    seatId: string; seatNumber: number; indexNumber: string; name: string; school: string;
    attendance: "UNKNOWN" | "PRESENT" | "ABSENT"; marks: Record<string, number>;
  }[];
  roundSubmitted: number;
  roundAssigned: number;
};

/** Everything the mark-entry grid needs for one round and judge slot. */
export async function getSheetData(roundId: string, slot: number | null, locale: string): Promise<SheetData | null> {
  const roundLabel = await getRoundLabel();
  const round = await db.round.findUnique({
    where: { id: roundId },
    include: {
      competition: { include: { ageCategory: true } },
      judges: { include: { judge: true }, orderBy: { slot: "asc" } },
      sheets: { include: { marks: true } },
      seats: {
        orderBy: { seatNumber: "asc" },
        include: { participation: { include: { entry: { include: { person: true } } } } },
      },
    },
  });
  if (!round) return null;
  const criteria = await roundCriteria(db, roundId);
  const assignment = round.judges.find((j) => j.slot === slot) ?? null;
  const sheet = assignment ? round.sheets.find((s) => s.judgeId === assignment.judgeId) ?? null : null;
  const marksBySeat = new Map<string, Record<string, number>>();
  for (const m of sheet?.marks ?? []) {
    const rec = marksBySeat.get(m.seatId) ?? {};
    rec[m.criterionId] = Number(m.value);
    marksBySeat.set(m.seatId, rec);
  }
  const submittedJudges = new Set(round.sheets.filter((s) => s.status === "SUBMITTED").map((s) => s.judgeId));
  const hasAdvancement = round.seats.some((s) => s.advanced);

  return {
    round: {
      id: round.id, label: roundLabel(round), stage: round.stage, status: round.status, markSource: round.markSource,
      competition: localized(locale, round.competition.name, round.competition.nameTa),
      category: localized(locale, round.competition.ageCategory.name, round.competition.ageCategory.nameTa),
      lockReason: round.lockReason, approved: !!round.approvedAt, hasAdvancement,
    },
    slots: round.judges.map((j) => ({ slot: j.slot, judgeId: j.judgeId, judgeName: j.judge.name, submitted: submittedJudges.has(j.judgeId) })),
    judgeId: assignment?.judgeId ?? null,
    sheet: sheet ? { status: sheet.status, submittedAt: sheet.submittedAt?.toISOString() ?? null } : null,
    criteria: criteria.map((c) => ({ id: c.id, name: localized(locale, c.name, c.nameTa), max: c.maxMarks, step: c.step })),
    rows: round.seats.map((s) => {
      const p = s.participation.entry.person;
      const first = localized(locale, p.firstName, p.firstNameTa);
      const last = localized(locale, p.lastName, p.lastNameTa);
      return {
        seatId: s.id, seatNumber: s.seatNumber, indexNumber: s.participation.entry.indexNumber,
        name: `${first} ${last}`.trim(), school: s.participation.entry.school, attendance: s.attendance,
        marks: marksBySeat.get(s.id) ?? {},
      };
    }),
    roundSubmitted: submittedJudges.size,
    roundAssigned: round.judges.length,
  };
}

export function rowTotal(marks: Record<string, number>) {
  return judgeTotal(Object.values(marks));
}
