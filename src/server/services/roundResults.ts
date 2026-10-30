import { averageScore, judgeTotal, rank } from "@/domain";
import type { Tx } from "./scoring";

/**
 * Recompute RoundResult rows for a round from its SUBMITTED sheets.
 * Average = mean of judge totals; ranks follow the edition's ranking mode (ties share a place).
 * Call inside a transaction after any change to submitted sheets or attendance.
 * Idempotent; safe for other agents (judge app submit, advancement) to call.
 */
export async function recomputeRound(tx: Tx, roundId: string) {
  const round = await tx.round.findUniqueOrThrow({
    where: { id: roundId },
    select: { competition: { select: { ageCategory: { select: { edition: { select: { rankingMode: true } } } } } } },
  });
  const mode = round.competition.ageCategory.edition.rankingMode;

  const [seats, sheets] = await Promise.all([
    tx.roundSeat.findMany({ where: { roundId }, select: { id: true, attendance: true } }),
    tx.markSheet.findMany({
      where: { roundId, status: "SUBMITTED" },
      select: { id: true, marks: { select: { seatId: true, value: true } } },
    }),
  ]);

  const totals = new Map<string, number[]>(); // seatId -> one total per submitted sheet
  for (const sheet of sheets) {
    const perSeat = new Map<string, number[]>();
    for (const m of sheet.marks) {
      const arr = perSeat.get(m.seatId) ?? [];
      arr.push(Number(m.value));
      perSeat.set(m.seatId, arr);
    }
    for (const [seatId, vals] of perSeat) {
      const arr = totals.get(seatId) ?? [];
      arr.push(judgeTotal(vals));
      totals.set(seatId, arr);
    }
  }

  const scored = seats.map((s) => {
    const t = s.attendance === "PRESENT" ? (totals.get(s.id) ?? []) : [];
    return { id: s.id, judgeCount: t.length, score: averageScore(t), present: s.attendance === "PRESENT" };
  });
  const ranked = new Map(rank(scored.map((s) => ({ id: s.id, score: s.score, present: s.present })), mode).map((r) => [r.id, r.place]));

  const keep = scored.filter((s) => s.score !== null);
  await tx.roundResult.deleteMany({ where: { seat: { roundId }, seatId: { notIn: keep.map((s) => s.id) } } });
  const now = new Date();
  for (const s of keep) {
    const data = { judgeCount: s.judgeCount, average: s.score as number, rank: ranked.get(s.id) ?? null, computedAt: now };
    await tx.roundResult.upsert({ where: { seatId: s.id }, create: { seatId: s.id, ...data }, update: data });
  }
  return { ranked: keep.length };
}
