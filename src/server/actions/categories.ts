"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { categorySchema, fieldErrors, type ActionResult } from "@/components/setup/schemas";

const actor = (u: { id: string; name: string }) => ({ type: "user" as const, id: u.id, name: u.name });

export async function createCategory(editionId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  const user = await requireCan("setup.manage");
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  const res = await db.$transaction(async (tx) => {
    if (!(await tx.edition.findUnique({ where: { id: editionId }, select: { id: true } }))) return "notFound" as const;
    if (await tx.ageCategory.findUnique({ where: { editionId_code: { editionId, code: parsed.data.code } } })) return "codeTaken" as const;
    const max = await tx.ageCategory.aggregate({ where: { editionId }, _max: { sortOrder: true } });
    const c = await tx.ageCategory.create({ data: { ...parsed.data, editionId, sortOrder: (max._max.sortOrder ?? -1) + 1 } });
    await writeAudit(tx, { actor: actor(user), action: "category.create", entityType: "AgeCategory", entityId: c.id, editionId, after: c });
    return c;
  });
  if (typeof res === "string") return res === "codeTaken" ? { ok: false, error: "invalid", fieldErrors: { code: "codeTaken" } } : { ok: false, error: res };
  revalidatePath("/setup/categories");
  return { ok: true, id: res.id };
}

export async function updateCategory(id: string, input: unknown): Promise<ActionResult> {
  const user = await requireCan("setup.manage");
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  const res = await db.$transaction(async (tx) => {
    const before = await tx.ageCategory.findUnique({ where: { id } });
    if (!before) return "notFound" as const;
    const clash = await tx.ageCategory.findFirst({ where: { editionId: before.editionId, code: parsed.data.code, id: { not: id } } });
    if (clash) return "codeTaken" as const;
    const after = await tx.ageCategory.update({ where: { id }, data: parsed.data });
    await writeAudit(tx, { actor: actor(user), action: "category.update", entityType: "AgeCategory", entityId: id, editionId: before.editionId, before, after });
    return "ok" as const;
  });
  if (res === "codeTaken") return { ok: false, error: "invalid", fieldErrors: { code: "codeTaken" } };
  if (res !== "ok") return { ok: false, error: res };
  revalidatePath("/setup/categories");
  return { ok: true };
}

export async function deleteCategory(id: string): Promise<ActionResult> {
  const user = await requireCan("setup.manage");
  const res = await db.$transaction(async (tx) => {
    const before = await tx.ageCategory.findUnique({ where: { id }, include: { _count: { select: { entries: true } } } });
    if (!before) return "notFound" as const;
    if (before._count.entries > 0) return "hasEntries" as const;
    const parts = await tx.participation.count({ where: { competition: { ageCategoryId: id } } });
    if (parts > 0) return "hasEntries" as const;
    await tx.ageCategory.delete({ where: { id } });
    await writeAudit(tx, { actor: actor(user), action: "category.delete", entityType: "AgeCategory", entityId: id, editionId: before.editionId, before: { code: before.code, name: before.name } });
    return "ok" as const;
  });
  if (res !== "ok") return { ok: false, error: res };
  revalidatePath("/setup/categories");
  return { ok: true };
}

export async function reorderCategories(editionId: string, orderedIds: string[]): Promise<ActionResult> {
  const user = await requireCan("setup.manage");
  const ids = z.array(z.string()).max(200).safeParse(orderedIds);
  if (!ids.success) return { ok: false, error: "invalid" };
  const res = await db.$transaction(async (tx) => {
    const existing = await tx.ageCategory.findMany({ where: { editionId }, select: { id: true } });
    const set = new Set(existing.map((e) => e.id));
    if (ids.data.length !== set.size || !ids.data.every((i) => set.has(i))) return "invalid" as const;
    await Promise.all(ids.data.map((id, i) => tx.ageCategory.update({ where: { id }, data: { sortOrder: i } })));
    await writeAudit(tx, { actor: actor(user), action: "category.reorder", entityType: "Edition", entityId: editionId, editionId, after: { order: ids.data } });
    return "ok" as const;
  });
  if (res !== "ok") return { ok: false, error: res };
  revalidatePath("/setup/categories");
  return { ok: true };
}
