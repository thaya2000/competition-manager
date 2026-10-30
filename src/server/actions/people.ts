"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { fillBlanks, mergeConflicts } from "@/domain/entryRules";
import { normalizeName } from "@/domain/duplicates";
import { searchPeopleBasic } from "@/server/queries/people";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });

const opt = z.string().trim().max(300).optional().transform((v) => v || null);

const personSchema = z.object({
  id: z.string().min(1),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  firstNameTa: opt,
  lastNameTa: opt,
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  phone: opt,
  email: opt,
  address: opt,
  guardianName: opt,
  guardianPhone: opt,
  notes: opt,
});

export async function updatePerson(input: z.input<typeof personSchema>): Promise<{ ok: true } | Fail> {
  const user = await requireCan("registration.write");
  const parsed = personSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { id, dateOfBirth, ...rest } = parsed.data;
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return fail("invalid");

  const existing = await db.person.findUnique({ where: { id } });
  if (!existing) return fail("notFound");

  await db.$transaction(async (tx) => {
    await tx.person.update({
      where: { id },
      data: { ...rest, dateOfBirth: dob, firstNameNorm: normalizeName(rest.firstName), lastNameNorm: normalizeName(rest.lastName) },
    });
    await writeAudit(tx, {
      actor: { type: "user", id: user.id, name: user.name },
      action: "person.update",
      entityType: "Person",
      entityId: id,
      before: { ...existing, dateOfBirth: existing.dateOfBirth.toISOString().slice(0, 10) },
      after: { ...rest, dateOfBirth },
    });
  });
  revalidatePath("/registration/people");
  revalidatePath(`/registration/people/${id}`);
  revalidatePath("/registration/entries");
  return { ok: true };
}

export async function searchPeopleForMerge(q: string) {
  await requireCan("users.manage");
  const s = z.string().trim().min(2).max(100).safeParse(q);
  return s.success ? searchPeopleBasic(s.data) : [];
}

const mergeSchema = z.object({ keepId: z.string().min(1), removeId: z.string().min(1) });

type MergeResult = { ok: true; moved: number } | (Fail & { conflictYears?: number[] });

/** Admin only. Moves all entries to the kept person, fills blank fields on the kept person, deletes the other. */
export async function mergePeople(input: z.input<typeof mergeSchema>): Promise<MergeResult> {
  const user = await requireCan("users.manage");
  const parsed = mergeSchema.safeParse(input);
  if (!parsed.success || parsed.data.keepId === parsed.data.removeId) return fail("invalid");
  const { keepId, removeId } = parsed.data;

  const result = await db.$transaction(async (tx): Promise<MergeResult> => {
    const include = { entries: { include: { edition: { select: { year: true } } } } };
    const [keep, remove] = await Promise.all([
      tx.person.findUnique({ where: { id: keepId }, include }),
      tx.person.findUnique({ where: { id: removeId }, include }),
    ]);
    if (!keep || !remove) return fail("notFound");
    const conflicts = mergeConflicts(keep.entries, remove.entries);
    if (conflicts.length) {
      return { ok: false, error: "mergeConflict", conflictYears: remove.entries.filter((e) => conflicts.includes(e.editionId)).map((e) => e.edition.year) };
    }

    const entryIds = remove.entries.map((e) => e.id);
    await tx.entry.updateMany({ where: { personId: removeId }, data: { personId: keepId } });
    const FILL = ["firstNameTa", "lastNameTa", "phone", "email", "address", "guardianName", "guardianPhone", "notes"] as const;
    const pick = (p: typeof keep) => Object.fromEntries(FILL.map((f) => [f, p[f]])) as Record<(typeof FILL)[number], string | null>;
    const fill = fillBlanks(pick(keep), pick(remove), [...FILL]);
    if (Object.keys(fill).length) await tx.person.update({ where: { id: keepId }, data: fill });
    await tx.person.delete({ where: { id: removeId } });

    await writeAudit(tx, {
      actor: { type: "user", id: user.id, name: user.name },
      action: "person.merge",
      entityType: "Person",
      entityId: keepId,
      before: { removed: { id: remove.id, personCode: remove.personCode, firstName: remove.firstName, lastName: remove.lastName, dateOfBirth: remove.dateOfBirth.toISOString().slice(0, 10) } },
      after: { keptPersonCode: keep.personCode, movedEntryIds: entryIds, filledFields: Object.keys(fill) },
    });
    return { ok: true, moved: entryIds.length };
  });

  if (result.ok) {
    revalidatePath("/registration/people");
    revalidatePath("/registration/entries");
    revalidatePath(`/registration/people/${keepId}`);
  }
  return result;
}
