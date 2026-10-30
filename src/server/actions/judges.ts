"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { currentEdition } from "@/lib/edition";
import { formatCode, generateCode, generateLinkToken, hashCode, hashLinkToken } from "@/lib/judge/codes";
import { zonedInputToUtc } from "@/lib/judge/window";

export type JudgeError = "invalid" | "notFound" | "hasSheets" | "slotTaken" | "alreadyAssigned" | "locked" | "reasonRequired" | "noChange" | "badWindow" | "noEdition";
export type JudgeResult<T = object> = ({ ok: true } & T) | { ok: false; error: JudgeError };

const tz = () => process.env.TZ_EVENT ?? "Asia/Colombo";
const actorOf = (u: { id: string; name: string }) => ({ type: "user" as const, id: u.id, name: u.name });
const refresh = () => { revalidatePath("/competition/judges"); revalidatePath("/competition/seating"); };
const isUnique = (e: unknown) => (e as { code?: string }).code === "P2002";

const judgeSchema = z.object({
  name: z.string().trim().min(1).max(120),
  title: z.string().trim().max(60).optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  email: z.string().trim().max(120).email().optional().or(z.literal("")),
});
const nul = (v?: string) => (v ? v : null);

export async function createJudge(input: z.infer<typeof judgeSchema>): Promise<JudgeResult<{ id: string }>> {
  const user = await requireCan("judges.manage");
  const p = judgeSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "noEdition" };
  const id = await db.$transaction(async (tx) => {
    const j = await tx.judge.create({ data: { editionId: edition.id, name: p.data.name, title: nul(p.data.title), phone: nul(p.data.phone), email: nul(p.data.email) } });
    await writeAudit(tx, { actor: actorOf(user), action: "judge.create", entityType: "Judge", entityId: j.id, editionId: edition.id, after: p.data });
    return j.id;
  });
  refresh();
  return { ok: true, id };
}

export async function updateJudge(input: z.infer<typeof judgeSchema> & { id: string }): Promise<JudgeResult> {
  const user = await requireCan("judges.manage");
  const p = judgeSchema.extend({ id: z.string().min(1) }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "noEdition" };
  const before = await db.judge.findFirst({ where: { id: p.data.id, editionId: edition.id } });
  if (!before) return { ok: false, error: "notFound" };
  const data = { name: p.data.name, title: nul(p.data.title), phone: nul(p.data.phone), email: nul(p.data.email) };
  await db.$transaction(async (tx) => {
    await tx.judge.update({ where: { id: before.id }, data });
    await writeAudit(tx, { actor: actorOf(user), action: "judge.update", entityType: "Judge", entityId: before.id, editionId: edition.id, before: { name: before.name, title: before.title, phone: before.phone, email: before.email }, after: data });
  });
  refresh();
  return { ok: true };
}

export async function deleteJudge(input: { id: string }): Promise<JudgeResult> {
  const user = await requireCan("judges.manage");
  const p = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "noEdition" };
  const j = await db.judge.findFirst({ where: { id: p.data.id, editionId: edition.id }, include: { _count: { select: { sheets: true } } } });
  if (!j) return { ok: false, error: "notFound" };
  if (j._count.sheets > 0) return { ok: false, error: "hasSheets" };
  await db.$transaction(async (tx) => {
    await tx.judge.delete({ where: { id: j.id } });
    await writeAudit(tx, { actor: actorOf(user), action: "judge.delete", entityType: "Judge", entityId: j.id, editionId: edition.id, before: { name: j.name } });
  });
  refresh();
  return { ok: true };
}

const assignSchema = z.object({ judgeId: z.string().min(1), roundId: z.string().min(1), slot: z.number().int().min(1).max(99).optional() });

/** Assigns a judge to a round. Without `slot`, takes the lowest free slot (1..n). */
export async function assignJudge(input: z.infer<typeof assignSchema>): Promise<JudgeResult<{ slot: number }>> {
  const user = await requireCan("judges.manage");
  const p = assignSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "noEdition" };
  try {
    const slot = await db.$transaction(async (tx) => {
      const [judge, round] = await Promise.all([
        tx.judge.findFirst({ where: { id: p.data.judgeId, editionId: edition.id } }),
        tx.round.findFirst({ where: { id: p.data.roundId, competition: { ageCategory: { editionId: edition.id } } }, include: { judges: true } }),
      ]);
      if (!judge || !round) throw new Error("notFound");
      if (round.status === "LOCKED" || round.status === "PUBLISHED") throw new Error("locked");
      if (round.judges.some((a) => a.judgeId === judge.id)) throw new Error("alreadyAssigned");
      const taken = new Set(round.judges.map((a) => a.slot));
      let slot = p.data.slot;
      if (slot === undefined) { slot = 1; while (taken.has(slot)) slot++; }
      else if (taken.has(slot)) throw new Error("slotTaken");
      await tx.judgeAssignment.create({ data: { judgeId: judge.id, roundId: round.id, slot } });
      await writeAudit(tx, { actor: actorOf(user), action: "judge.assign", entityType: "Round", entityId: round.id, editionId: edition.id, after: { judgeId: judge.id, judge: judge.name, slot } });
      return slot;
    });
    refresh();
    return { ok: true, slot };
  } catch (e) {
    const m = (e as Error).message;
    if (m === "notFound" || m === "locked" || m === "alreadyAssigned" || m === "slotTaken") return { ok: false, error: m };
    if (isUnique(e)) return { ok: false, error: "slotTaken" };
    throw e;
  }
}

export async function changeSlot(input: { assignmentId: string; slot: number }): Promise<JudgeResult> {
  const user = await requireCan("judges.manage");
  const p = z.object({ assignmentId: z.string().min(1), slot: z.number().int().min(1).max(99) }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "noEdition" };
  const a = await db.judgeAssignment.findFirst({ where: { id: p.data.assignmentId, judge: { editionId: edition.id } }, include: { round: true } });
  if (!a) return { ok: false, error: "notFound" };
  if (a.round.status === "LOCKED" || a.round.status === "PUBLISHED") return { ok: false, error: "locked" };
  try {
    await db.$transaction(async (tx) => {
      await tx.judgeAssignment.update({ where: { id: a.id }, data: { slot: p.data.slot } });
      await writeAudit(tx, { actor: actorOf(user), action: "judge.slot", entityType: "Round", entityId: a.roundId, editionId: edition.id, before: { judgeId: a.judgeId, slot: a.slot }, after: { judgeId: a.judgeId, slot: p.data.slot } });
    });
  } catch (e) {
    if (isUnique(e)) return { ok: false, error: "slotTaken" };
    throw e;
  }
  refresh();
  return { ok: true };
}

export async function unassignJudge(input: { assignmentId: string }): Promise<JudgeResult> {
  const user = await requireCan("judges.manage");
  const p = z.object({ assignmentId: z.string().min(1) }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "noEdition" };
  const a = await db.judgeAssignment.findFirst({ where: { id: p.data.assignmentId, judge: { editionId: edition.id } }, include: { round: true } });
  if (!a) return { ok: false, error: "notFound" };
  if (a.round.status === "LOCKED" || a.round.status === "PUBLISHED") return { ok: false, error: "locked" };
  const sheet = await db.markSheet.findUnique({ where: { roundId_judgeId: { roundId: a.roundId, judgeId: a.judgeId } }, select: { id: true } });
  if (sheet) return { ok: false, error: "hasSheets" };
  await db.$transaction(async (tx) => {
    await tx.judgeAssignment.delete({ where: { id: a.id } });
    await writeAudit(tx, { actor: actorOf(user), action: "judge.unassign", entityType: "Round", entityId: a.roundId, editionId: edition.id, before: { judgeId: a.judgeId, slot: a.slot } });
  });
  refresh();
  return { ok: true };
}

const sourceSchema = z.object({ roundId: z.string().min(1), source: z.enum(["PAPER", "DIGITAL"]), reason: z.string().trim().max(500).optional() });

/**
 * Per-round mark source. DIGITAL -> PAPER is the emergency switch that lets staff type the sheets:
 * it needs a reason and is audited. PAPER -> DIGITAL is a plain setup change (also audited).
 */
export async function setMarkSource(input: z.infer<typeof sourceSchema>): Promise<JudgeResult> {
  const user = await requireCan("judges.manage");
  const p = sourceSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "noEdition" };
  const round = await db.round.findFirst({ where: { id: p.data.roundId, competition: { ageCategory: { editionId: edition.id } } } });
  if (!round) return { ok: false, error: "notFound" };
  if (round.markSource === p.data.source) return { ok: false, error: "noChange" };
  if (round.status === "LOCKED" || round.status === "PUBLISHED") return { ok: false, error: "locked" };
  const toPaper = round.markSource === "DIGITAL" && p.data.source === "PAPER";
  if (toPaper && !p.data.reason) return { ok: false, error: "reasonRequired" };
  await db.$transaction(async (tx) => {
    await tx.round.update({ where: { id: round.id }, data: { markSource: p.data.source } });
    await writeAudit(tx, {
      actor: actorOf(user), action: "round.markSource", entityType: "Round", entityId: round.id, editionId: edition.id,
      before: { markSource: round.markSource }, after: { markSource: p.data.source }, reason: toPaper ? p.data.reason : undefined,
    });
  });
  refresh();
  return { ok: true };
}

const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
const codeSchema = z.object({
  judgeId: z.string().min(1),
  /** Wall-clock "YYYY-MM-DDTHH:mm" in the event time zone. */
  validFrom: localDateTime,
  validUntil: localDateTime,
});

/**
 * Creates a new access code and revokes the judge's earlier active ones.
 * The plain code and link token are returned once and never stored.
 */
export async function generateAccessCode(input: z.infer<typeof codeSchema>): Promise<JudgeResult<{ code: string; linkUrl: string; validFrom: string; validUntil: string }>> {
  const user = await requireCan("judges.manage");
  const p = codeSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "noEdition" };
  const judge = await db.judge.findFirst({ where: { id: p.data.judgeId, editionId: edition.id } });
  if (!judge) return { ok: false, error: "notFound" };
  const validFrom = zonedInputToUtc(p.data.validFrom, tz());
  const validUntil = zonedInputToUtc(p.data.validUntil, tz());
  if (!(validUntil > validFrom) || validUntil <= new Date()) return { ok: false, error: "badWindow" };

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode();
    const token = generateLinkToken();
    try {
      await db.$transaction(async (tx) => {
        const revoked = await tx.accessCode.updateMany({ where: { judgeId: judge.id, revokedAt: null, validUntil: { gt: new Date() } }, data: { revokedAt: new Date() } });
        const row = await tx.accessCode.create({
          data: { judgeId: judge.id, codeHash: hashCode(code), linkTokenHash: hashLinkToken(token), validFrom, validUntil, createdById: user.id },
        });
        await writeAudit(tx, { actor: actorOf(user), action: "accessCode.create", entityType: "AccessCode", entityId: row.id, editionId: edition.id, after: { judgeId: judge.id, judge: judge.name, validFrom, validUntil, revokedPrevious: revoked.count } });
      });
      refresh();
      const base = (process.env.APP_URL ?? "").replace(/\/$/, "");
      return { ok: true, code: formatCode(code), linkUrl: `${base}/judge?t=${token}`, validFrom: validFrom.toISOString(), validUntil: validUntil.toISOString() };
    } catch (e) {
      if (isUnique(e)) continue; // hash collision, extremely unlikely: retry
      throw e;
    }
  }
  throw new Error("Could not generate a unique access code");
}

export async function revokeAccessCode(input: { judgeId: string }): Promise<JudgeResult<{ revoked: number }>> {
  const user = await requireCan("judges.manage");
  const p = z.object({ judgeId: z.string().min(1) }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "noEdition" };
  const judge = await db.judge.findFirst({ where: { id: p.data.judgeId, editionId: edition.id } });
  if (!judge) return { ok: false, error: "notFound" };
  const count = await db.$transaction(async (tx) => {
    const r = await tx.accessCode.updateMany({ where: { judgeId: judge.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await writeAudit(tx, { actor: actorOf(user), action: "accessCode.revoke", entityType: "Judge", entityId: judge.id, editionId: edition.id, after: { revoked: r.count } });
    return r.count;
  });
  refresh();
  return { ok: true, revoked: count };
}
