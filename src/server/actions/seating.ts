"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { generateSeatOrder } from "@/domain/seating";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { currentEdition } from "@/lib/edition";
import { zonedInputToUtc } from "@/lib/judge/window";

export type SeatingResult<T = object> = ({ ok: true } & T) | { ok: false; error: "invalid" | "notFound" | "locked" | "needsRoomAndTime" | "noSeats" };

const tz = () => process.env.TZ_EVENT ?? "Asia/Colombo";
const EDITABLE: readonly string[] = ["DRAFT", "SEATED"];

async function loadRound(roundId: string) {
  const edition = await currentEdition();
  if (!edition) return null;
  const round = await db.round.findFirst({ where: { id: roundId, competition: { ageCategory: { editionId: edition.id } } } });
  return round ? { edition, round } : null;
}

const scheduleSchema = z.object({
  roundId: z.string().min(1),
  roomId: z.string().min(1).nullable(),
  /** Wall-clock "YYYY-MM-DDTHH:mm" in the event time zone. */
  scheduledAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).nullable(),
  durationMinutes: z.number().int().min(5).max(1440).optional(),
});

export async function setRoundSchedule(input: z.infer<typeof scheduleSchema>): Promise<SeatingResult<{ scheduledAt: string | null; durationMinutes: number }>> {
  const user = await requireCan("planning.manage");
  const p = scheduleSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const found = await loadRound(p.data.roundId);
  if (!found) return { ok: false, error: "notFound" };
  const { edition, round } = found;
  if (round.status === "LOCKED" || round.status === "PUBLISHED") return { ok: false, error: "locked" };
  if (p.data.roomId) {
    const room = await db.room.findFirst({ where: { id: p.data.roomId, editionId: edition.id }, select: { id: true } });
    if (!room) return { ok: false, error: "notFound" };
  }
  const scheduledAt = p.data.scheduledAt ? zonedInputToUtc(p.data.scheduledAt, tz()) : null;
  await db.$transaction(async (tx) => {
    await tx.round.update({ where: { id: round.id }, data: { roomId: p.data.roomId, scheduledAt, ...(p.data.durationMinutes ? { durationMinutes: p.data.durationMinutes } : {}) } });
    await writeAudit(tx, {
      actor: { type: "user", id: user.id, name: user.name }, action: "round.schedule", entityType: "Round", entityId: round.id, editionId: edition.id,
      before: { roomId: round.roomId, scheduledAt: round.scheduledAt, durationMinutes: round.durationMinutes }, after: { roomId: p.data.roomId, scheduledAt, durationMinutes: p.data.durationMinutes ?? round.durationMinutes },
    });
  });
  revalidatePath("/competition/seating");
  return { ok: true, scheduledAt: scheduledAt?.toISOString() ?? null, durationMinutes: p.data.durationMinutes ?? round.durationMinutes };
}

const orderSchema = z.object({ roundId: z.string().min(1), mode: z.enum(["INDEX", "RANDOM"]), seed: z.number().int().min(0).max(2_147_483_647).optional() });

/** Renumbers the existing seats of a round (created by the round planner) in index or seeded random order. */
export async function generateSeating(input: z.infer<typeof orderSchema>): Promise<SeatingResult<{ seed: number | null }>> {
  const user = await requireCan("planning.manage");
  const p = orderSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const found = await loadRound(p.data.roundId);
  if (!found) return { ok: false, error: "notFound" };
  const { edition, round } = found;
  if (!EDITABLE.includes(round.status)) return { ok: false, error: "locked" };
  const seed = p.data.mode === "RANDOM" ? (p.data.seed ?? Math.floor(Math.random() * 2_147_483_647)) : null;
  const done = await db.$transaction(async (tx) => {
    const seats = await tx.roundSeat.findMany({ where: { roundId: round.id }, include: { participation: { include: { entry: { select: { indexNumber: true } } } } } });
    if (seats.length === 0) return false;
    const order = generateSeatOrder(seats.map((s) => ({ id: s.id, indexNumber: s.participation.entry.indexNumber })), p.data.mode, seed ?? 1);
    // Two passes avoid tripping @@unique([roundId, seatNumber]) mid-update.
    for (const [i, id] of order.entries()) await tx.roundSeat.update({ where: { id }, data: { seatNumber: -(i + 1) } });
    for (const [i, id] of order.entries()) await tx.roundSeat.update({ where: { id }, data: { seatNumber: i + 1 } });
    await writeAudit(tx, {
      actor: { type: "user", id: user.id, name: user.name }, action: "round.seatOrder", entityType: "Round", entityId: round.id, editionId: edition.id,
      after: { mode: p.data.mode, seed, seats: seats.length },
    });
    return true;
  }, { timeout: 30_000 });
  if (!done) return { ok: false, error: "noSeats" };
  revalidatePath("/competition/seating");
  return { ok: true, seed };
}

const seatedSchema = z.object({ roundIds: z.array(z.string().min(1)).min(1).max(500) });

/** DRAFT -> SEATED. Each round needs a room, a time and at least one seat; others are returned as skipped. */
export async function markSeated(input: z.infer<typeof seatedSchema>): Promise<SeatingResult<{ seated: string[]; skipped: string[] }>> {
  const user = await requireCan("planning.manage");
  const p = seatedSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "notFound" };
  const seated: string[] = [];
  const skipped: string[] = [];
  await db.$transaction(async (tx) => {
    const rounds = await tx.round.findMany({
      where: { id: { in: p.data.roundIds }, competition: { ageCategory: { editionId: edition.id } } },
      include: { _count: { select: { seats: true } } },
    });
    for (const r of rounds) {
      if (r.status !== "DRAFT" || !r.roomId || !r.scheduledAt || r._count.seats === 0) { skipped.push(r.id); continue; }
      await tx.round.update({ where: { id: r.id }, data: { status: "SEATED" } });
      await writeAudit(tx, {
        actor: { type: "user", id: user.id, name: user.name }, action: "round.seated", entityType: "Round", entityId: r.id, editionId: edition.id,
        before: { status: r.status }, after: { status: "SEATED" },
      });
      seated.push(r.id);
    }
  }, { timeout: 30_000 });
  revalidatePath("/competition/seating");
  if (seated.length === 0) return { ok: false, error: "needsRoomAndTime" };
  return { ok: true, seated, skipped };
}
