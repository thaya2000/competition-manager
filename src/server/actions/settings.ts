"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { fieldErrors, settingsSchema, type ActionResult } from "@/components/setup/schemas";

const KEYS = ["indexPattern", "sequenceScope", "rankingMode", "formatThreshold", "participationCertsForAbsent", "publicResultsEnabled"] as const;
const pick = (e: Record<string, unknown>) => Object.fromEntries(KEYS.map((k) => [k, e[k]]));

export async function updateSettings(editionId: string, input: unknown): Promise<ActionResult> {
  const user = await requireCan("setup.manage");
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  const found = await db.$transaction(async (tx) => {
    const before = await tx.edition.findUnique({ where: { id: editionId } });
    if (!before) return false;
    const after = await tx.edition.update({ where: { id: editionId }, data: parsed.data });
    await writeAudit(tx, {
      actor: { type: "user", id: user.id, name: user.name },
      action: "edition.settings",
      entityType: "Edition",
      entityId: editionId,
      editionId,
      before: pick(before),
      after: pick(after),
    });
    return true;
  });
  if (!found) return { ok: false, error: "notFound" };
  revalidatePath("/admin/settings");
  revalidatePath("/setup/edition");
  return { ok: true };
}
