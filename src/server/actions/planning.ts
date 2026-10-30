"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { heatLabel } from "@/domain";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { planLockState } from "@/server/queries/planning";

export type ActionResult = { ok: true } | { ok: false; error: string };

const schema = z.object({
  competitionId: z.string().min(1),
  format: z.enum(["SINGLE", "HEATS_FINAL"]),
  advancePerHeat: z.number().int().min(1).max(100).nullable(),
  /** per-heat override, aligned with `heats`; null = use advancePerHeat */
  heatAdvance: z.array(z.number().int().min(1).max(100).nullable()).optional(),
  heats: z.array(z.array(z.string().min(1))).min(1).max(60),
  reason: z.string().trim().max(300).optional(),
  options: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Save the plan for one competition: creates/updates Rounds and replaces their RoundSeats.
 * Error codes map to messages `planning.errors.<code>`.
 */
export async function savePlan(input: z.input<typeof schema>): Promise<ActionResult> {
  const user = await requireCan("planning.manage");
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const d = parsed.data;
  if (d.format === "SINGLE" && d.heats.length !== 1) return { ok: false, error: "invalid" };
  if (d.format === "HEATS_FINAL" && (d.heats.length < 2 || d.advancePerHeat === null)) return { ok: false, error: "invalid" };
  if (d.heats.some((h) => h.length === 0)) return { ok: false, error: "emptyHeat" };

  const result = await db.$transaction(async (tx): Promise<ActionResult> => {
    const comp = await tx.competition.findUnique({
      where: { id: d.competitionId },
      include: { ageCategory: true, rounds: { orderBy: { sequence: "asc" }, include: { seats: { select: { participationId: true } } } } },
    });
    if (!comp) return { ok: false, error: "notFound" };
    const editionId = comp.ageCategory.editionId;

    const lock = planLockState(comp.rounds);
    if (lock === "frozen") return { ok: false, error: "frozen" };
    if (lock === "seated" && !d.reason) return { ok: false, error: "reasonRequired" };

    const valid = await tx.participation.findMany({
      where: { competitionId: comp.id, withdrawn: false, entry: { editionId, status: "REGISTERED" } },
      select: { id: true },
    });
    const validIds = new Set(valid.map((v) => v.id));
    const placed = d.heats.flat();
    if (new Set(placed).size !== placed.length || placed.length !== validIds.size || placed.some((id) => !validIds.has(id))) {
      return { ok: false, error: "participantsChanged" };
    }

    const before = comp.rounds.map((r) => ({ stage: r.stage, label: r.label, status: r.status, seats: r.seats.length, advanceCount: r.advanceCount }));

    // The final (if any) is derived from heat results, so a re-plan always discards it.
    await tx.round.deleteMany({ where: { competitionId: comp.id, stage: "FINAL" } });
    const targets = d.heats.map((ids, i) => ({
      stage: d.format === "SINGLE" ? ("SINGLE" as const) : ("HEAT" as const),
      label: d.format === "SINGLE" ? "Single" : `Heat ${heatLabel(i)}`,
      sequence: i + 1,
      advanceCount: d.format === "SINGLE" ? null : (d.heatAdvance?.[i] ?? null),
      ids,
    }));
    await tx.round.deleteMany({ where: { competitionId: comp.id, sequence: { gt: targets.length } } });

    const existing = new Map(comp.rounds.map((r) => [r.sequence, r]));
    for (const t of targets) {
      const found = existing.get(t.sequence);
      let roundId: string;
      if (found && found.stage !== "FINAL") {
        await tx.round.update({ where: { id: found.id }, data: { stage: t.stage, label: t.label, advanceCount: t.advanceCount } });
        await tx.roundSeat.deleteMany({ where: { roundId: found.id } });
        roundId = found.id;
      } else {
        roundId = (
          await tx.round.create({
            data: { competitionId: comp.id, stage: t.stage, label: t.label, sequence: t.sequence, advanceCount: t.advanceCount },
          })
        ).id;
      }
      await tx.roundSeat.createMany({
        data: t.ids.map((participationId, i) => ({ roundId, participationId, seatNumber: i + 1 })),
      });
    }

    await tx.competition.update({
      where: { id: comp.id },
      data: { format: d.format, advancePerHeat: d.format === "SINGLE" ? null : d.advancePerHeat },
    });

    await writeAudit(tx, {
      actor: { type: "user", id: user.id, name: user.name },
      action: lock === "seated" ? "plan.override" : "plan.save",
      entityType: "Competition",
      entityId: comp.id,
      editionId,
      before: { format: comp.format, advancePerHeat: comp.advancePerHeat, rounds: before },
      after: {
        format: d.format,
        advancePerHeat: d.advancePerHeat,
        heatSizes: d.heats.map((h) => h.length),
        heatAdvance: d.heatAdvance,
        options: d.options,
      },
      reason: d.reason,
    });
    return { ok: true };
  });
  if (result.ok) {
    revalidatePath("/competition/planning");
    revalidatePath(`/competition/planning/${d.competitionId}`);
    revalidatePath("/competition/rounds");
  }
  return result;
}
