"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { planLockState } from "@/server/queries/planning";
import type { ActionResult } from "./planning";

const schema = z.object({ competitionId: z.string().min(1), reason: z.string().trim().max(300).optional() });

/** Remove every round of a competition (back to unplanned). Blocked once marking has started. */
export async function clearPlan(input: z.input<typeof schema>): Promise<ActionResult> {
  const user = await requireCan("planning.manage");
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { competitionId, reason } = parsed.data;

  const result = await db.$transaction(async (tx): Promise<ActionResult> => {
    const comp = await tx.competition.findUnique({
      where: { id: competitionId },
      include: { ageCategory: true, rounds: { include: { _count: { select: { seats: true } } } } },
    });
    if (!comp) return { ok: false, error: "notFound" };
    const lock = planLockState(comp.rounds);
    if (lock === "frozen") return { ok: false, error: "frozen" };
    if (lock === "seated" && !reason) return { ok: false, error: "reasonRequired" };

    await tx.round.deleteMany({ where: { competitionId } });
    await tx.competition.update({ where: { id: competitionId }, data: { format: null, advancePerHeat: null } });
    await writeAudit(tx, {
      actor: { type: "user", id: user.id, name: user.name },
      action: "plan.clear",
      entityType: "Competition",
      entityId: competitionId,
      editionId: comp.ageCategory.editionId,
      before: { format: comp.format, rounds: comp.rounds.map((r) => ({ stage: r.stage, label: r.label, status: r.status, seats: r._count.seats })) },
      after: null,
      reason,
    });
    return { ok: true };
  });
  if (result.ok) {
    revalidatePath("/competition/planning");
    revalidatePath(`/competition/planning/${competitionId}`);
    revalidatePath("/competition/rounds");
  }
  return result;
}
