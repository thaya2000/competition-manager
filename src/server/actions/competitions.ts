"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { competitionSchema, fieldErrors, type ActionResult } from "@/components/setup/schemas";

const actor = (u: { id: string; name: string }) => ({ type: "user" as const, id: u.id, name: u.name });

export async function createCompetition(categoryId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  const user = await requireCan("setup.manage");
  const parsed = competitionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  const res = await db.$transaction(async (tx) => {
    const cat = await tx.ageCategory.findUnique({ where: { id: categoryId } });
    if (!cat) return "notFound" as const;
    const scheme = await tx.markingScheme.findFirst({ where: { id: parsed.data.markingSchemeId, editionId: cat.editionId } });
    if (!scheme) return "invalidScheme" as const;
    if (await tx.competition.findUnique({ where: { ageCategoryId_code: { ageCategoryId: categoryId, code: parsed.data.code } } })) return "codeTaken" as const;
    const max = await tx.competition.aggregate({ where: { ageCategoryId: categoryId }, _max: { sortOrder: true } });
    const c = await tx.competition.create({ data: { ...parsed.data, ageCategoryId: categoryId, sortOrder: (max._max.sortOrder ?? -1) + 1 } });
    await writeAudit(tx, { actor: actor(user), action: "competition.create", entityType: "Competition", entityId: c.id, editionId: cat.editionId, after: c });
    return c;
  });
  if (typeof res === "string") return res === "codeTaken" ? { ok: false, error: "invalid", fieldErrors: { code: "codeTaken" } } : { ok: false, error: res };
  revalidatePath("/setup/categories");
  return { ok: true, id: res.id };
}

export async function updateCompetition(id: string, input: unknown): Promise<ActionResult> {
  const user = await requireCan("setup.manage");
  const parsed = competitionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  const res = await db.$transaction(async (tx) => {
    const before = await tx.competition.findUnique({ where: { id }, include: { ageCategory: true } });
    if (!before) return "notFound" as const;
    const editionId = before.ageCategory.editionId;
    const scheme = await tx.markingScheme.findFirst({ where: { id: parsed.data.markingSchemeId, editionId } });
    if (!scheme) return "invalidScheme" as const;
    const clash = await tx.competition.findFirst({ where: { ageCategoryId: before.ageCategoryId, code: parsed.data.code, id: { not: id } } });
    if (clash) return "codeTaken" as const;
    const { ageCategory: _ac, ...prev } = before;
    void _ac;
    const after = await tx.competition.update({ where: { id }, data: parsed.data });
    await writeAudit(tx, { actor: actor(user), action: "competition.update", entityType: "Competition", entityId: id, editionId, before: prev, after });
    return "ok" as const;
  });
  if (res === "codeTaken") return { ok: false, error: "invalid", fieldErrors: { code: "codeTaken" } };
  if (res !== "ok") return { ok: false, error: res };
  revalidatePath("/setup/categories");
  return { ok: true };
}

export async function deleteCompetition(id: string): Promise<ActionResult> {
  const user = await requireCan("setup.manage");
  const res = await db.$transaction(async (tx) => {
    const before = await tx.competition.findUnique({ where: { id }, include: { ageCategory: true } });
    if (!before) return "notFound" as const;
    if ((await tx.participation.count({ where: { competitionId: id } })) > 0) return "hasEntries" as const;
    await tx.competition.delete({ where: { id } });
    await writeAudit(tx, { actor: actor(user), action: "competition.delete", entityType: "Competition", entityId: id, editionId: before.ageCategory.editionId, before: { code: before.code, name: before.name } });
    return "ok" as const;
  });
  if (res !== "ok") return { ok: false, error: res };
  revalidatePath("/setup/categories");
  return { ok: true };
}

export async function reorderCompetitions(categoryId: string, orderedIds: string[]): Promise<ActionResult> {
  const user = await requireCan("setup.manage");
  const ids = z.array(z.string()).max(200).safeParse(orderedIds);
  if (!ids.success) return { ok: false, error: "invalid" };
  const res = await db.$transaction(async (tx) => {
    const cat = await tx.ageCategory.findUnique({ where: { id: categoryId }, include: { competitions: { select: { id: true } } } });
    if (!cat) return "notFound" as const;
    const set = new Set(cat.competitions.map((c) => c.id));
    if (ids.data.length !== set.size || !ids.data.every((i) => set.has(i))) return "invalid" as const;
    await Promise.all(ids.data.map((id, i) => tx.competition.update({ where: { id }, data: { sortOrder: i } })));
    await writeAudit(tx, { actor: actor(user), action: "competition.reorder", entityType: "AgeCategory", entityId: categoryId, editionId: cat.editionId, after: { order: ids.data } });
    return "ok" as const;
  });
  if (res !== "ok") return { ok: false, error: res };
  revalidatePath("/setup/categories");
  return { ok: true };
}
