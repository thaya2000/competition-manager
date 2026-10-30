"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { judgeTotal, validateMark } from "@/domain";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { MARKING_STATUSES, roundCriteria, sheetGaps, type Tx } from "@/server/services/scoring";
import { recomputeRound } from "@/server/services/roundResults";

type Fail = { ok: false; error: string; detail?: string };
const fail = (error: string, detail?: string): Fail => ({ ok: false, error, detail });
const actor = (u: { id: string; name: string }) => ({ type: "user" as const, id: u.id, name: u.name });

const id = z.string().min(1).max(40);

async function loadRound(tx: Tx, roundId: string) {
  return tx.round.findUnique({
    where: { id: roundId },
    select: {
      id: true, status: true, markSource: true, label: true, needsReview: true, approvedAt: true, competitionId: true,
      competition: { select: { ageCategory: { select: { editionId: true } } } },
    },
  });
}

function refresh() {
  revalidatePath("/competition/marks");
  revalidatePath("/results");
}

const saveSchema = z.object({
  roundId: id, judgeId: id, seatId: id, criterionId: id,
  value: z.number().finite().nullable(),
});

/** Autosave one cell. value=null clears it. Range, step and status are enforced here, not only in the UI. */
export async function saveMark(input: z.input<typeof saveSchema>) {
  const p = saveSchema.safeParse(input);
  if (!p.success) return fail("INVALID");
  const user = await requireCan("marks.enter");
  const { roundId, judgeId, seatId, criterionId, value } = p.data;

  return db.$transaction(async (tx) => {
    const round = await loadRound(tx, roundId);
    if (!round) return fail("NOT_FOUND");
    if (round.markSource === "DIGITAL") return fail("DIGITAL_ROUND");
    if (!(MARKING_STATUSES as readonly string[]).includes(round.status)) return fail("ROUND_CLOSED");

    const assignment = await tx.judgeAssignment.findUnique({ where: { judgeId_roundId: { judgeId, roundId } } });
    if (!assignment) return fail("NOT_ASSIGNED");
    const seat = await tx.roundSeat.findFirst({ where: { id: seatId, roundId }, select: { id: true, attendance: true } });
    if (!seat) return fail("NOT_FOUND");
    if (seat.attendance === "ABSENT") return fail("ABSENT");
    const criteria = await roundCriteria(tx, roundId);
    const criterion = criteria.find((c) => c.id === criterionId);
    if (!criterion) return fail("NOT_FOUND");

    if (value !== null) {
      const v = validateMark(value, criterion.maxMarks, criterion.step);
      if (!v.ok) return fail(v.error ?? "INVALID", String(criterion.maxMarks));
    }

    let sheet = await tx.markSheet.findUnique({ where: { roundId_judgeId: { roundId, judgeId } } });
    if (sheet?.status === "SUBMITTED") return fail("SHEET_LOCKED");
    sheet ??= await tx.markSheet.create({ data: { roundId, judgeId, source: round.markSource } });

    const key = { sheetId_seatId_criterionId: { sheetId: sheet.id, seatId, criterionId } };
    const prev = await tx.mark.findUnique({ where: key });
    const before = prev ? Number(prev.value) : null;
    if (value === null) {
      if (prev) await tx.mark.delete({ where: key });
    } else {
      await tx.mark.upsert({ where: key, create: { sheetId: sheet.id, seatId, criterionId, value }, update: { value } });
    }

    if (round.status === "SEATED") await tx.round.update({ where: { id: roundId }, data: { status: "MARKING" } });
    if (value !== null && seat.attendance === "UNKNOWN") {
      await tx.roundSeat.update({ where: { id: seatId }, data: { attendance: "PRESENT" } });
    }

    // Edits made after an admin unlock must be traceable (README 6.7); first-time entry is not audited per cell.
    if (before !== value) {
      const wasUnlocked = await tx.auditLog.findFirst({
        where: { entityType: "MarkSheet", entityId: sheet.id, action: "marksheet.unlock" },
        select: { id: true },
      });
      if (wasUnlocked) {
        await writeAudit(tx, {
          actor: actor(user), action: "mark.update", entityType: "MarkSheet", entityId: sheet.id,
          editionId: round.competition.ageCategory.editionId,
          before: { seatId, criterionId, value: before }, after: { seatId, criterionId, value },
        });
      }
    }

    const rowMarks = await tx.mark.findMany({ where: { sheetId: sheet.id, seatId }, select: { value: true } });
    return { ok: true as const, total: judgeTotal(rowMarks.map((m) => Number(m.value))) };
  });
}

const attendanceSchema = z.object({ roundId: id, seatId: id, attendance: z.enum(["PRESENT", "ABSENT", "UNKNOWN"]) });

/** Attendance is per seat (shared by every judge's sheet), so it is frozen once any sheet is submitted. */
export async function setAttendance(input: z.input<typeof attendanceSchema>) {
  const p = attendanceSchema.safeParse(input);
  if (!p.success) return fail("INVALID");
  const user = await requireCan("marks.enter");
  const { roundId, seatId, attendance } = p.data;

  const res = await db.$transaction(async (tx) => {
    const round = await loadRound(tx, roundId);
    if (!round) return fail("NOT_FOUND");
    if (!(MARKING_STATUSES as readonly string[]).includes(round.status)) return fail("ROUND_CLOSED");
    if ((await tx.markSheet.count({ where: { roundId, status: "SUBMITTED" } })) > 0) return fail("SHEET_LOCKED");
    const seat = await tx.roundSeat.findFirst({ where: { id: seatId, roundId } });
    if (!seat) return fail("NOT_FOUND");
    if (seat.attendance === attendance) return { ok: true as const };

    if (attendance === "ABSENT") {
      // Absent participants carry no marks.
      await tx.mark.deleteMany({ where: { seatId, sheet: { roundId } } });
    }
    await tx.roundSeat.update({ where: { id: seatId }, data: { attendance } });
    if (round.status === "SEATED") await tx.round.update({ where: { id: roundId }, data: { status: "MARKING" } });
    await writeAudit(tx, {
      actor: actor(user), action: "roundSeat.attendance", entityType: "RoundSeat", entityId: seatId,
      editionId: round.competition.ageCategory.editionId,
      before: { attendance: seat.attendance }, after: { attendance },
    });
    return { ok: true as const };
  });
  if (res.ok) refresh();
  return res;
}

const submitSchema = z.object({ roundId: id, judgeId: id });

/** Submit and lock a sheet; locks the round once every assigned judge has submitted. */
export async function submitSheet(input: z.input<typeof submitSchema>) {
  const p = submitSchema.safeParse(input);
  if (!p.success) return fail("INVALID");
  const user = await requireCan("marksheet.submit");
  const { roundId, judgeId } = p.data;

  const res = await db.$transaction(async (tx) => {
    const round = await loadRound(tx, roundId);
    if (!round) return fail("NOT_FOUND");
    if (round.markSource === "DIGITAL") return fail("DIGITAL_ROUND");
    if (!(MARKING_STATUSES as readonly string[]).includes(round.status)) return fail("ROUND_CLOSED");
    const sheet = await tx.markSheet.findUnique({ where: { roundId_judgeId: { roundId, judgeId } } });
    if (!sheet) return fail("INCOMPLETE");
    if (sheet.status === "SUBMITTED") return fail("SHEET_LOCKED");

    const gaps = await sheetGaps(tx, sheet.id, roundId);
    if (gaps.undecided > 0) return fail("ATTENDANCE_UNSET", String(gaps.undecided));
    if (gaps.presentCount === 0) return fail("NO_PRESENT");
    if (!gaps.completeness.complete) return fail("INCOMPLETE", String(gaps.completeness.missing.length));

    const editionId = round.competition.ageCategory.editionId;
    await tx.markSheet.update({
      where: { id: sheet.id },
      data: { status: "SUBMITTED", submittedAt: new Date(), submittedByUserId: user.id, submittedByJudge: false },
    });
    await writeAudit(tx, {
      actor: actor(user), action: "marksheet.submit", entityType: "MarkSheet", entityId: sheet.id, editionId,
      before: { status: sheet.status }, after: { status: "SUBMITTED" },
    });
    await recomputeRound(tx, roundId);

    const [assigned, submitted] = await Promise.all([
      tx.judgeAssignment.findMany({ where: { roundId }, select: { judgeId: true } }),
      tx.markSheet.findMany({ where: { roundId, status: "SUBMITTED" }, select: { judgeId: true } }),
    ]);
    const done = new Set(submitted.map((s) => s.judgeId));
    const allIn = assigned.length > 0 && assigned.every((a) => done.has(a.judgeId));
    if (allIn) {
      await tx.round.update({ where: { id: roundId }, data: { status: "LOCKED", lockReason: null } });
      await writeAudit(tx, {
        actor: actor(user), action: "round.lock", entityType: "Round", entityId: roundId, editionId,
        before: { status: round.status }, after: { status: "LOCKED" }, reason: "All assigned judges submitted",
      });
    }
    return { ok: true as const, roundLocked: allIn };
  });
  if (res.ok) refresh();
  return res;
}

const lockSchema = z.object({ roundId: id, reason: z.string().trim().max(500).optional() });

/** Organizer lock. With fewer than all assigned sheets submitted, a reason is required. */
export async function lockRound(input: z.input<typeof lockSchema>) {
  const p = lockSchema.safeParse(input);
  if (!p.success) return fail("INVALID");
  const user = await requireCan("planning.manage");
  const { roundId, reason } = p.data;

  const res = await db.$transaction(async (tx) => {
    const round = await loadRound(tx, roundId);
    if (!round) return fail("NOT_FOUND");
    if (!(MARKING_STATUSES as readonly string[]).includes(round.status)) return fail("ROUND_CLOSED");
    const [assigned, submitted] = await Promise.all([
      tx.judgeAssignment.findMany({ where: { roundId }, select: { judgeId: true } }),
      tx.markSheet.findMany({ where: { roundId, status: "SUBMITTED" }, select: { judgeId: true } }),
    ]);
    if (submitted.length === 0) return fail("NO_SUBMITTED");
    const done = new Set(submitted.map((s) => s.judgeId));
    const missing = assigned.filter((a) => !done.has(a.judgeId)).length;
    if (missing > 0 && !reason) return fail("REASON_REQUIRED", String(missing));

    await tx.round.update({ where: { id: roundId }, data: { status: "LOCKED", lockReason: missing > 0 ? reason : null } });
    await recomputeRound(tx, roundId);
    await writeAudit(tx, {
      actor: actor(user), action: "round.lock", entityType: "Round", entityId: roundId,
      editionId: round.competition.ageCategory.editionId,
      before: { status: round.status }, after: { status: "LOCKED", missingJudges: missing }, reason,
    });
    return { ok: true as const };
  });
  if (res.ok) refresh();
  return res;
}

const unlockSchema = z.object({ roundId: id, judgeId: id, reason: z.string().trim().min(3).max(500) });

/** Admin only: reopen a submitted sheet. Flags downstream approval/advancement as needing review. */
export async function unlockSheet(input: z.input<typeof unlockSchema>) {
  const p = unlockSchema.safeParse(input);
  if (!p.success) return fail("INVALID");
  const user = await requireCan("marksheet.unlock");
  const { roundId, judgeId, reason } = p.data;

  const res = await db.$transaction(async (tx) => {
    const round = await loadRound(tx, roundId);
    if (!round) return fail("NOT_FOUND");
    const sheet = await tx.markSheet.findUnique({ where: { roundId_judgeId: { roundId, judgeId } } });
    if (!sheet || sheet.status !== "SUBMITTED") return fail("NOT_SUBMITTED");
    const editionId = round.competition.ageCategory.editionId;

    const advanced = await tx.roundSeat.count({ where: { roundId, advanced: true } });
    const downstream = !!round.approvedAt || advanced > 0;

    await tx.markSheet.update({ where: { id: sheet.id }, data: { status: "DRAFT", submittedAt: null, submittedByUserId: null } });
    await tx.round.update({
      where: { id: roundId },
      data: { status: "MARKING", lockReason: "Sheet unlocked by admin", ...(downstream ? { needsReview: true } : {}) },
    });
    if (advanced > 0) {
      // The final seated from this heat must be re-reviewed too.
      await tx.round.updateMany({
        where: { competitionId: round.competitionId, stage: "FINAL", seats: { some: {} } },
        data: { needsReview: true },
      });
    }
    await recomputeRound(tx, roundId);
    await writeAudit(tx, {
      actor: actor(user), action: "marksheet.unlock", entityType: "MarkSheet", entityId: sheet.id, editionId,
      before: { status: "SUBMITTED", roundStatus: round.status, needsReview: round.needsReview },
      after: { status: "DRAFT", roundStatus: "MARKING", needsReview: downstream ? true : round.needsReview },
      reason,
    });
    return { ok: true as const, downstream };
  });
  if (res.ok) refresh();
  return res;
}

const paperSchema = z.object({ roundId: id, reason: z.string().trim().min(3).max(500) });

/** A DIGITAL round blocks staff typing; the organizer can switch it to PAPER (audited). */
export async function switchRoundToPaper(input: z.input<typeof paperSchema>) {
  const p = paperSchema.safeParse(input);
  if (!p.success) return fail("INVALID");
  const user = await requireCan("planning.manage");
  const res = await db.$transaction(async (tx) => {
    const round = await loadRound(tx, p.data.roundId);
    if (!round) return fail("NOT_FOUND");
    if (round.markSource === "PAPER") return { ok: true as const };
    if ((await tx.markSheet.count({ where: { roundId: round.id, status: "SUBMITTED" } })) > 0) return fail("SHEET_LOCKED");
    await tx.round.update({ where: { id: round.id }, data: { markSource: "PAPER" } });
    await tx.markSheet.updateMany({ where: { roundId: round.id }, data: { source: "PAPER" } });
    await writeAudit(tx, {
      actor: actor(user), action: "round.markSource", entityType: "Round", entityId: round.id,
      editionId: round.competition.ageCategory.editionId,
      before: { markSource: "DIGITAL" }, after: { markSource: "PAPER" }, reason: p.data.reason,
    });
    return { ok: true as const };
  });
  if (res.ok) refresh();
  return res;
}
