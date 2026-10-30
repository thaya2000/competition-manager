"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { endJudgeSession, getJudgeSession, type JudgeSession } from "@/lib/judge/session";
import { signInJudge, type SignInResult } from "@/lib/judge/signin";
import { parseSheetNotes, stringifySheetNotes } from "@/server/queries/judge";
import { recomputeRound } from "@/server/services/roundResults";
import { sheetCompleteness, validateMark, judgeTotal } from "@/domain";

export async function signInWithCode(raw: string): Promise<SignInResult> {
  const parsed = z.string().min(1).max(40).safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid" };
  return signInJudge("code", parsed.data);
}

export async function signOutJudge() {
  await endJudgeSession();
}

type Fail = { ok: false; error: "session" | "forbidden" | "locked" | "invalid" | "incomplete"; missing?: number };

const changeSchema = z.object({
  seatId: z.string().min(1).max(40),
  criterionId: z.string().min(1).max(40).optional(),
  value: z.number().finite().nullable().optional(),
  attendance: z.enum(["PRESENT", "ABSENT"]).optional(),
  note: z.string().max(1000).optional(),
});
const saveSchema = z.object({ roundId: z.string().min(1).max(40), changes: z.array(changeSchema).min(1).max(300) });

/** Loads what a judge action needs and verifies the judge may touch this round. Never trusts client ids. */
async function loadContext(session: JudgeSession, roundId: string) {
  const a = await db.judgeAssignment.findUnique({
    where: { judgeId_roundId: { judgeId: session.judgeId, roundId } },
    include: {
      round: {
        include: {
          competition: { include: { markingScheme: { include: { criteria: true } } } },
          schemeOverride: { include: { criteria: true } },
          seats: { select: { id: true, attendance: true } },
        },
      },
    },
  });
  if (!a || a.round.markSource !== "DIGITAL" || a.round.status === "DRAFT") return null;
  const round = a.round;
  return { round, criteria: (round.schemeOverride ?? round.competition.markingScheme).criteria };
}

/** Debounced autosave. Draft changes are not audited one by one; attendance and submit are. */
export async function saveJudgeDraft(input: unknown): Promise<{ ok: true; savedAt: string } | Fail> {
  const session = await getJudgeSession();
  if (!session) return { ok: false, error: "session" };
  const p = saveSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const ctx = await loadContext(session, p.data.roundId);
  if (!ctx) return { ok: false, error: "forbidden" };
  const { round, criteria } = ctx;
  if (round.status === "LOCKED" || round.status === "PUBLISHED") return { ok: false, error: "locked" };
  const seatIds = new Map(round.seats.map((s) => [s.id, s.attendance]));
  const critById = new Map(criteria.map((c) => [c.id, c]));

  for (const c of p.data.changes) {
    if (!seatIds.has(c.seatId)) return { ok: false, error: "forbidden" };
    if (c.criterionId !== undefined) {
      const cr = critById.get(c.criterionId);
      if (!cr) return { ok: false, error: "forbidden" };
      if (c.value !== null && c.value !== undefined && !validateMark(c.value, Number(cr.maxMarks), Number(cr.step)).ok) {
        return { ok: false, error: "invalid" };
      }
    }
  }

  return db.$transaction(async (tx): Promise<{ ok: true; savedAt: string } | Fail> => {
    const sheet = await tx.markSheet.upsert({
      where: { roundId_judgeId: { roundId: round.id, judgeId: session.judgeId } },
      create: { roundId: round.id, judgeId: session.judgeId, source: "DIGITAL" },
      update: {},
    });
    if (sheet.status === "SUBMITTED") return { ok: false, error: "locked" };

    const attendance = new Map(seatIds);
    let notes = parseSheetNotes(sheet.notes);
    let notesChanged = false;
    for (const c of p.data.changes) {
      if (c.attendance && attendance.get(c.seatId) !== c.attendance) {
        const before = attendance.get(c.seatId);
        await tx.roundSeat.update({ where: { id: c.seatId }, data: { attendance: c.attendance } });
        attendance.set(c.seatId, c.attendance);
        await writeAudit(tx, {
          actor: { type: "judge", id: session.judgeId, name: session.judgeName },
          action: "roundseat.attendance",
          entityType: "RoundSeat",
          entityId: c.seatId,
          editionId: session.editionId,
          before: { attendance: before },
          after: { attendance: c.attendance },
        });
      }
      if (c.criterionId !== undefined && c.value !== undefined) {
        if (c.value === null) {
          await tx.mark.deleteMany({ where: { sheetId: sheet.id, seatId: c.seatId, criterionId: c.criterionId } });
        } else {
          await tx.mark.upsert({
            where: { sheetId_seatId_criterionId: { sheetId: sheet.id, seatId: c.seatId, criterionId: c.criterionId } },
            create: { sheetId: sheet.id, seatId: c.seatId, criterionId: c.criterionId, value: c.value },
            update: { value: c.value },
          });
          if (attendance.get(c.seatId) === "UNKNOWN") {
            await tx.roundSeat.update({ where: { id: c.seatId }, data: { attendance: "PRESENT" } });
            attendance.set(c.seatId, "PRESENT");
          }
        }
      }
      if (c.note !== undefined) {
        notes = { ...notes };
        if (c.note.trim()) notes[c.seatId] = c.note;
        else delete notes[c.seatId];
        notesChanged = true;
      }
    }
    if (notesChanged) await tx.markSheet.update({ where: { id: sheet.id }, data: { notes: stringifySheetNotes(notes) } });
    if (round.status === "SEATED") await tx.round.update({ where: { id: round.id }, data: { status: "MARKING" } });
    return { ok: true, savedAt: new Date().toISOString() };
  });
}

/** Final: after this the judge cannot change marks. Completeness is verified server-side. */
export async function submitJudgeSheet(input: unknown): Promise<{ ok: true } | Fail> {
  const session = await getJudgeSession();
  if (!session) return { ok: false, error: "session" };
  const p = z.object({ roundId: z.string().min(1).max(40) }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const ctx = await loadContext(session, p.data.roundId);
  if (!ctx) return { ok: false, error: "forbidden" };
  const { round, criteria } = ctx;
  if (round.status === "LOCKED" || round.status === "PUBLISHED") return { ok: false, error: "locked" };

  return db.$transaction(async (tx): Promise<{ ok: true } | Fail> => {
    const sheet = await tx.markSheet.findUnique({
      where: { roundId_judgeId: { roundId: round.id, judgeId: session.judgeId } },
      include: { marks: true },
    });
    if (!sheet) return { ok: false, error: "incomplete", missing: round.seats.length * criteria.length };
    if (sheet.status === "SUBMITTED") return { ok: false, error: "locked" };
    const seats = await tx.roundSeat.findMany({ where: { roundId: round.id }, select: { id: true, attendance: true } });
    const unknown = seats.filter((s) => s.attendance === "UNKNOWN").length;
    const present = seats.filter((s) => s.attendance === "PRESENT").map((s) => s.id);
    const grid: Record<string, Record<string, number>> = {};
    for (const m of sheet.marks) (grid[m.seatId] ??= {})[m.criterionId] = Number(m.value);
    const check = sheetCompleteness(present, criteria.map((c) => c.id), grid);
    if (unknown > 0 || !check.complete) return { ok: false, error: "incomplete", missing: check.missing.length + unknown };

    const done = await tx.markSheet.updateMany({
      where: { id: sheet.id, status: "DRAFT" },
      data: { status: "SUBMITTED", submittedAt: new Date(), submittedByJudge: true, source: "DIGITAL" },
    });
    if (done.count !== 1) return { ok: false, error: "locked" };
    const totals = present.map((id) => judgeTotal(Object.values(grid[id] ?? {})));
    await writeAudit(tx, {
      actor: { type: "judge", id: session.judgeId, name: session.judgeName },
      action: "marksheet.submit",
      entityType: "MarkSheet",
      entityId: sheet.id,
      editionId: session.editionId,
      before: { status: "DRAFT" },
      after: { status: "SUBMITTED", participants: present.length, grandTotal: judgeTotal(totals) },
    });
    await recomputeRound(tx, round.id);
    revalidatePath("/judge/rounds");
    revalidatePath(`/judge/rounds/${round.id}`);
    return { ok: true };
  });
}
