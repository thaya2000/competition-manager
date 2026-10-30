"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";

type Result = { ok: true } | { ok: false; error: string };
// error values are message keys under admin.users.errors
const fail = (error: string): Result => ({ ok: false, error });

const role = z.enum(["ADMIN", "ORGANIZER", "DATA_ENTRY"]);
const locale = z.enum(["en", "ta"]);
const password = z.string().min(10).max(200);

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(200),
  role,
  locale,
  password,
});

const safe = (u: { id: string; name: string; email: string; role: string; locale: string; active: boolean }) =>
  ({ id: u.id, name: u.name, email: u.email, role: u.role, locale: u.locale, active: u.active });

const done = (): Result => { revalidatePath("/admin/users"); return { ok: true }; };

/** Another active admin must remain after `userId` loses admin rights or is deactivated. */
async function otherActiveAdmins(tx: Prisma.TransactionClient, userId: string) {
  return tx.user.count({ where: { role: "ADMIN", active: true, id: { not: userId } } });
}

export async function createUser(input: unknown): Promise<Result> {
  const actor = await requireCan("users.manage");
  const p = createSchema.safeParse(input);
  if (!p.success) return fail(p.error.issues.some((i) => i.path[0] === "password") ? "password" : "invalid");
  const d = p.data;
  if (await db.user.findUnique({ where: { email: d.email }, select: { id: true } })) return fail("emailTaken");
  const passwordHash = await bcrypt.hash(d.password, 12);
  await db.$transaction(async (tx) => {
    const u = await tx.user.create({ data: { name: d.name, email: d.email, role: d.role, locale: d.locale, passwordHash } });
    await writeAudit(tx, { actor: { type: "user", id: actor.id, name: actor.name }, action: "user.create", entityType: "User", entityId: u.id, after: safe(u) });
  });
  return done();
}

export async function updateUser(input: unknown): Promise<Result> {
  const actor = await requireCan("users.manage");
  const p = z.object({ id: z.string().min(1), name: z.string().trim().min(1).max(120), role, locale }).safeParse(input);
  if (!p.success) return fail("invalid");
  const d = p.data;
  const res = await db.$transaction(async (tx): Promise<Result> => {
    const before = await tx.user.findUnique({ where: { id: d.id } });
    if (!before) return fail("notFound");
    if (before.role === "ADMIN" && d.role !== "ADMIN" && before.active && (await otherActiveAdmins(tx, d.id)) === 0) return fail("lastAdmin");
    const after = await tx.user.update({ where: { id: d.id }, data: { name: d.name, role: d.role, locale: d.locale } });
    await writeAudit(tx, { actor: { type: "user", id: actor.id, name: actor.name }, action: before.role !== after.role ? "user.role_change" : "user.update", entityType: "User", entityId: d.id, before: safe(before), after: safe(after) });
    return { ok: true };
  });
  return res.ok ? done() : res;
}

export async function setUserActive(input: unknown): Promise<Result> {
  const actor = await requireCan("users.manage");
  const p = z.object({ id: z.string().min(1), active: z.boolean() }).safeParse(input);
  if (!p.success) return fail("invalid");
  const { id, active } = p.data;
  if (!active && id === actor.id) return fail("self");
  const res = await db.$transaction(async (tx): Promise<Result> => {
    const before = await tx.user.findUnique({ where: { id } });
    if (!before) return fail("notFound");
    if (!active && before.role === "ADMIN" && before.active && (await otherActiveAdmins(tx, id)) === 0) return fail("lastAdmin");
    const after = await tx.user.update({ where: { id }, data: { active } });
    await writeAudit(tx, { actor: { type: "user", id: actor.id, name: actor.name }, action: active ? "user.reactivate" : "user.deactivate", entityType: "User", entityId: id, before: safe(before), after: safe(after) });
    return { ok: true };
  });
  return res.ok ? done() : res;
}

export async function resetUserPassword(input: unknown): Promise<Result> {
  const actor = await requireCan("users.manage");
  const p = z.object({ id: z.string().min(1), password }).safeParse(input);
  if (!p.success) return fail("password");
  const passwordHash = await bcrypt.hash(p.data.password, 12);
  const res = await db.$transaction(async (tx): Promise<Result> => {
    const u = await tx.user.findUnique({ where: { id: p.data.id }, select: { id: true, email: true } });
    if (!u) return fail("notFound");
    await tx.user.update({ where: { id: u.id }, data: { passwordHash } });
    // never log the hash or password
    await writeAudit(tx, { actor: { type: "user", id: actor.id, name: actor.name }, action: "user.password_reset", entityType: "User", entityId: u.id, after: { email: u.email } });
    return { ok: true };
  });
  return res.ok ? done() : res;
}
