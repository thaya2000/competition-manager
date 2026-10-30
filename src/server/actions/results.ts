"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rank, winners } from "@/domain";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { db } from "@/lib/db";

type Fail = { ok: false; error: string; detail?: string };
const fail = (error: string, detail?: string): Fail => ({ ok: false, error, detail });
const actor = (u: { id: string; name: string }) => ({ type: "user" as const, id: u.id, name: u.name });
const idSchema = z.object({ roundId: z.string().min(1).max(40) });

function refresh() {
  revalidatePath("/results");
  revalidatePath("/dashboard");
  revalidatePath("/board");
}

async function loadRound(tx: Parameters<Parameters<typeof db.$transaction>[0]>[0], roundId: string) {
  return tx.round.findUnique({
    where: { id: roundId },
    select: {
      id: true, stage: true, status: true, approvedAt: true, publishedAt: true, needsReview: true, competitionId: true,
      competition: { select: { winnerPlaces: true, ageCategory: { select: { editionId: true, edition: { select: { rankingMode: true } } } } } },
    },
  });
}

/** Approve winners (admin): creates Award rows from the locked round's ranking. */
export async function approveWinners(input: z.input<typeof idSchema>) {
  const p = idSchema.safeParse(input);
  if (!p.success) return fail("INVALID");
  const user = await requireCan("winners.approve");

  const res = await db.$transaction(async (tx) => {
    const round = await loadRound(tx, p.data.roundId);
    if (!round) return fail("NOT_FOUND");
    if (round.stage === "HEAT") return fail("NOT_FINAL");
    if (round.status !== "LOCKED" && round.status !== "PUBLISHED") return fail("NOT_LOCKED");

    const seats = await tx.roundSeat.findMany({
      where: { roundId: round.id },
      select: { participationId: true, attendance: true, result: { select: { average: true } } },
    });
    const ranked = rank(
      seats.map((s) => ({ id: s.participationId, score: s.result ? Number(s.result.average) : null, present: s.attendance === "PRESENT" })),
      round.competition.ageCategory.edition.rankingMode,
    );
    const won = winners(ranked, round.competition.winnerPlaces);
    if (won.length === 0) return fail("NO_WINNERS");

    const allParts = await tx.participation.findMany({ where: { competitionId: round.competitionId }, select: { id: true } });
    const previous = await tx.award.findMany({ where: { participationId: { in: allParts.map((a) => a.id) } }, select: { participationId: true, place: true } });
    await tx.award.deleteMany({ where: { participationId: { in: allParts.map((a) => a.id) } } });
    for (const w of won) {
      await tx.award.create({ data: { participationId: w.id, place: w.place as number, approvedById: user.id } });
    }
    await tx.round.update({ where: { id: round.id }, data: { approvedAt: new Date(), approvedById: user.id, needsReview: false } });
    await writeAudit(tx, {
      actor: actor(user), action: "winners.approve", entityType: "Round", entityId: round.id,
      editionId: round.competition.ageCategory.editionId,
      before: { awards: previous, approvedAt: round.approvedAt },
      after: { awards: won.map((w) => ({ participationId: w.id, place: w.place })) },
    });
    return { ok: true as const, count: won.length };
  });
  if (res.ok) refresh();
  return res;
}

/** Publish approved results (admin). */
export async function publishResults(input: z.input<typeof idSchema>) {
  const p = idSchema.safeParse(input);
  if (!p.success) return fail("INVALID");
  const user = await requireCan("winners.approve");
  const res = await db.$transaction(async (tx) => {
    const round = await loadRound(tx, p.data.roundId);
    if (!round) return fail("NOT_FOUND");
    if (!round.approvedAt) return fail("NOT_APPROVED");
    if (round.needsReview) return fail("NEEDS_REVIEW");
    await tx.round.update({ where: { id: round.id }, data: { status: "PUBLISHED", publishedAt: new Date() } });
    await writeAudit(tx, {
      actor: actor(user), action: "results.publish", entityType: "Round", entityId: round.id,
      editionId: round.competition.ageCategory.editionId, before: { status: round.status }, after: { status: "PUBLISHED" },
    });
    return { ok: true as const };
  });
  if (res.ok) refresh();
  return res;
}

const revokeSchema = z.object({
  roundId: z.string().min(1).max(40),
  reason: z.string().trim().min(3).max(500),
  /** Set after the UI warned that printed certificates exist. */
  acknowledgePrinted: z.boolean().optional(),
});

/** Revoke approval (admin, audited). Warns first if winner certificates were already printed. */
export async function revokeApproval(input: z.input<typeof revokeSchema>) {
  const p = revokeSchema.safeParse(input);
  if (!p.success) return fail("INVALID");
  const user = await requireCan("winners.approve");
  const res = await db.$transaction(async (tx) => {
    const round = await loadRound(tx, p.data.roundId);
    if (!round) return fail("NOT_FOUND");
    if (!round.approvedAt) return fail("NOT_APPROVED");

    const parts = await tx.participation.findMany({ where: { competitionId: round.competitionId }, select: { id: true } });
    const ids = parts.map((x) => x.id);
    const printed = await tx.certificate.count({ where: { participationId: { in: ids }, kind: "WINNER", printCount: { gt: 0 } } });
    if (printed > 0 && !p.data.acknowledgePrinted) return fail("PRINTED", String(printed));

    const awards = await tx.award.findMany({ where: { participationId: { in: ids } }, select: { participationId: true, place: true } });
    await tx.award.deleteMany({ where: { participationId: { in: ids } } });
    await tx.round.update({
      where: { id: round.id },
      data: { approvedAt: null, approvedById: null, publishedAt: null, ...(round.status === "PUBLISHED" ? { status: "LOCKED" as const } : {}) },
    });
    await writeAudit(tx, {
      actor: actor(user), action: "winners.revoke", entityType: "Round", entityId: round.id,
      editionId: round.competition.ageCategory.editionId,
      before: { awards, status: round.status, approvedAt: round.approvedAt, printedCertificates: printed },
      after: { awards: [], status: round.status === "PUBLISHED" ? "LOCKED" : round.status },
      reason: p.data.reason,
    });
    return { ok: true as const };
  });
  if (res.ok) refresh();
  return res;
}

/** Take published results offline but keep the approval. */
export async function unpublishResults(input: z.input<typeof idSchema>) {
  const p = idSchema.safeParse(input);
  if (!p.success) return fail("INVALID");
  const user = await requireCan("winners.approve");
  const res = await db.$transaction(async (tx) => {
    const round = await loadRound(tx, p.data.roundId);
    if (!round) return fail("NOT_FOUND");
    if (round.status !== "PUBLISHED") return fail("NOT_PUBLISHED");
    await tx.round.update({ where: { id: round.id }, data: { status: "LOCKED", publishedAt: null } });
    await writeAudit(tx, {
      actor: actor(user), action: "results.unpublish", entityType: "Round", entityId: round.id,
      editionId: round.competition.ageCategory.editionId, before: { status: "PUBLISHED" }, after: { status: "LOCKED" },
    });
    return { ok: true as const };
  });
  if (res.ok) refresh();
  return res;
}
