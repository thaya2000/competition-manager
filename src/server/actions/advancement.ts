"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { computeAdvancement } from "@/domain";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { heatsAllLocked, loadHeatBlocks } from "@/server/queries/planning";
import type { ActionResult } from "./planning";

const schema = z.object({ competitionId: z.string().min(1) });

/**
 * Confirm (or redo) advancement: recomputes the proposal from locked heats on the server,
 * flags advancing seats, and creates/replaces the final round with fresh seats (no marks carried over).
 */
export async function confirmAdvancement(input: z.input<typeof schema>): Promise<ActionResult> {
  const user = await requireCan("advancement.confirm");
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { competitionId } = parsed.data;

  const result = await db.$transaction(async (tx): Promise<ActionResult> => {
    const comp = await tx.competition.findUnique({
      where: { id: competitionId },
      include: { ageCategory: true, rounds: { where: { stage: "FINAL" } } },
    });
    if (!comp) return { ok: false, error: "notFound" };
    if (comp.format !== "HEATS_FINAL" || comp.advancePerHeat === null) return { ok: false, error: "notHeats" };

    const heats = await loadHeatBlocks(tx, competitionId);
    if (!heatsAllLocked(heats)) return { ok: false, error: "heatsNotLocked" };
    const existing = comp.rounds[0];
    if (existing && existing.status !== "DRAFT") return { ok: false, error: "finalSeated" };

    const { advancing, notices } = computeAdvancement(
      heats.map((h) => ({
        heat: h.roundId,
        advanceCount: h.advanceCount ?? undefined,
        entries: h.entries.map((e) => ({ id: e.seatId, score: e.score, present: e.present })),
      })),
      comp.advancePerHeat,
    );
    if (advancing.length === 0) return { ok: false, error: "nobodyAdvances" };

    const bySeat = new Map(heats.flatMap((h) => h.entries).map((e) => [e.seatId, e]));
    const chosen = advancing
      .map((a) => bySeat.get(a.id)!)
      .sort((a, b) => a.indexSeq - b.indexSeq || a.indexNumber.localeCompare(b.indexNumber));

    const sequence = Math.max(...heats.map((h) => h.sequence)) + 1;
    const markSource = (await tx.round.findUnique({ where: { id: heats[0].roundId }, select: { markSource: true } }))?.markSource ?? "PAPER";
    let finalId: string;
    if (existing) {
      finalId = existing.id;
      await tx.roundSeat.deleteMany({ where: { roundId: finalId } });
    } else {
      finalId = (await tx.round.create({ data: { competitionId, stage: "FINAL", label: "Final", sequence, markSource } })).id;
    }
    await tx.roundSeat.createMany({
      data: chosen.map((c, i) => ({ roundId: finalId, participationId: c.participationId, seatNumber: i + 1 })),
    });

    const heatIds = heats.map((h) => h.roundId);
    await tx.roundSeat.updateMany({ where: { roundId: { in: heatIds } }, data: { advanced: false } });
    await tx.roundSeat.updateMany({ where: { id: { in: advancing.map((a) => a.id) } }, data: { advanced: true } });

    await writeAudit(tx, {
      actor: { type: "user", id: user.id, name: user.name },
      action: existing ? "advancement.redo" : "advancement.confirm",
      entityType: "Competition",
      entityId: competitionId,
      editionId: comp.ageCategory.editionId,
      before: existing ? { finalRoundId: existing.id } : null,
      after: { finalRoundId: finalId, advancing: advancing.length, ties: notices },
    });
    return { ok: true };
  });
  if (result.ok) {
    revalidatePath(`/competition/planning/${competitionId}`);
    revalidatePath("/competition/rounds");
  }
  return result;
}
