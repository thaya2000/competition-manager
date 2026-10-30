"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { fieldErrors, roomSchema, type ActionResult } from "@/components/setup/schemas";

const actor = (u: { id: string; name: string }) => ({ type: "user" as const, id: u.id, name: u.name });

export async function createRoom(editionId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  const user = await requireCan("setup.manage");
  const parsed = roomSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  const res = await db.$transaction(async (tx) => {
    if (!(await tx.edition.findUnique({ where: { id: editionId }, select: { id: true } }))) return null;
    const r = await tx.room.create({ data: { ...parsed.data, editionId } });
    await writeAudit(tx, { actor: actor(user), action: "room.create", entityType: "Room", entityId: r.id, editionId, after: r });
    return r;
  });
  if (!res) return { ok: false, error: "notFound" };
  revalidatePath("/setup/rooms");
  return { ok: true, id: res.id };
}

export async function updateRoom(id: string, input: unknown): Promise<ActionResult> {
  const user = await requireCan("setup.manage");
  const parsed = roomSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  const ok = await db.$transaction(async (tx) => {
    const before = await tx.room.findUnique({ where: { id } });
    if (!before) return false;
    const after = await tx.room.update({ where: { id }, data: parsed.data });
    await writeAudit(tx, { actor: actor(user), action: "room.update", entityType: "Room", entityId: id, editionId: before.editionId, before, after });
    return true;
  });
  if (!ok) return { ok: false, error: "notFound" };
  revalidatePath("/setup/rooms");
  return { ok: true };
}

export async function deleteRoom(id: string): Promise<ActionResult> {
  const user = await requireCan("setup.manage");
  const res = await db.$transaction(async (tx) => {
    const before = await tx.room.findUnique({ where: { id }, include: { _count: { select: { rounds: true } } } });
    if (!before) return "notFound" as const;
    if (before._count.rounds > 0) return "inUse" as const;
    await tx.room.delete({ where: { id } });
    await writeAudit(tx, { actor: actor(user), action: "room.delete", entityType: "Room", entityId: id, editionId: before.editionId, before: { name: before.name, capacity: before.capacity } });
    return "ok" as const;
  });
  if (res !== "ok") return { ok: false, error: res };
  revalidatePath("/setup/rooms");
  return { ok: true };
}
