"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { can } from "@/lib/auth/permissions";
import { requireCan } from "@/lib/auth/session";
import { diffCompetitions, isFirstRoundSeated, lockedChanges } from "@/domain/entryRules";
import { sequenceKey, formatIndexNumber } from "@/domain/indexNumber";
import { getEntryDetail } from "@/server/queries/entries";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });

export async function loadEntryDetail(entryId: string) {
  await requireCan("registration.write");
  return getEntryDetail(z.string().min(1).parse(entryId));
}

const updateSchema = z.object({
  entryId: z.string().min(1),
  school: z.string().trim().min(1).max(200),
  grade: z.string().trim().min(1).max(20),
  ageCategoryId: z.string().min(1),
  competitionIds: z.array(z.string().min(1)).min(1),
  certificateLocale: z.enum(["en", "ta"]),
  notes: z.string().trim().max(1000).optional(),
  reason: z.string().trim().max(500).optional(),
});

async function seatedMap(competitionIds: string[]) {
  const rounds = await db.round.findMany({ where: { competitionId: { in: competitionIds } }, select: { competitionId: true, sequence: true, status: true } });
  const out: Record<string, boolean> = {};
  for (const id of competitionIds) out[id] = isFirstRoundSeated(rounds.filter((r) => r.competitionId === id));
  return out;
}

export async function updateEntry(input: z.input<typeof updateSchema>): Promise<{ ok: true } | Fail> {
  const user = await requireCan("registration.write");
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const d = parsed.data;

  const entry = await db.entry.findUnique({ where: { id: d.entryId }, include: { participations: { include: { _count: { select: { seats: true } } } } } });
  if (!entry) return fail("notFound");

  const comps = await db.competition.findMany({ where: { id: { in: d.competitionIds } }, select: { id: true, ageCategoryId: true } });
  const category = await db.ageCategory.findUnique({ where: { id: d.ageCategoryId }, select: { editionId: true } });
  if (!category || category.editionId !== entry.editionId) return fail("invalid");
  if (comps.length !== d.competitionIds.length || comps.some((c) => c.ageCategoryId !== d.ageCategoryId)) return fail("competitionCategory");

  const current = entry.participations.filter((p) => !p.withdrawn).map((p) => p.competitionId);
  const diff = diffCompetitions(current, d.competitionIds);
  const touched = [...diff.added, ...diff.removed];
  const seated = touched.length ? await seatedMap(touched) : {};
  const locked = lockedChanges(diff, seated);
  if (locked.length && !can(user, "planning.manage")) return fail("needsOrganizer");

  const before = { school: entry.school, grade: entry.grade, ageCategoryId: entry.ageCategoryId, certificateLocale: entry.certificateLocale, notes: entry.notes, competitionIds: current };
  const after = { school: d.school, grade: d.grade, ageCategoryId: d.ageCategoryId, certificateLocale: d.certificateLocale, notes: d.notes || null, competitionIds: d.competitionIds };

  await db.$transaction(async (tx) => {
    await tx.entry.update({
      where: { id: entry.id },
      data: { school: d.school, grade: d.grade, ageCategoryId: d.ageCategoryId, certificateLocale: d.certificateLocale, notes: d.notes || null },
    });
    for (const compId of diff.removed) {
      const p = entry.participations.find((x) => x.competitionId === compId)!;
      // Keep the row when it already holds seats so history is not lost.
      if (p._count.seats > 0) await tx.participation.update({ where: { id: p.id }, data: { withdrawn: true } });
      else await tx.participation.delete({ where: { id: p.id } });
    }
    for (const compId of diff.added) {
      const existing = entry.participations.find((x) => x.competitionId === compId);
      if (existing) await tx.participation.update({ where: { id: existing.id }, data: { withdrawn: false } });
      else await tx.participation.create({ data: { entryId: entry.id, competitionId: compId } });
    }
    await writeAudit(tx, {
      actor: { type: "user", id: user.id, name: user.name },
      action: "entry.update",
      entityType: "Entry",
      entityId: entry.id,
      editionId: entry.editionId,
      before,
      after: { ...after, afterSeating: locked.length > 0 ? locked : undefined },
      reason: d.reason,
    });
  });

  revalidatePath("/registration/entries");
  revalidatePath(`/registration/people/${entry.personId}`);
  return { ok: true };
}

const statusSchema = z.object({
  entryIds: z.array(z.string().min(1)).min(1).max(500),
  status: z.enum(["REGISTERED", "WITHDRAWN"]),
  reason: z.string().trim().max(500).optional(),
});

/** Withdraw or restore one or many entries. Index numbers are never released. */
export async function setEntriesStatus(input: z.input<typeof statusSchema>): Promise<{ ok: true; count: number } | Fail> {
  const user = await requireCan("registration.write");
  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { entryIds, status, reason } = parsed.data;

  const entries = await db.entry.findMany({
    where: { id: { in: entryIds } },
    select: { id: true, editionId: true, personId: true, status: true, participations: { where: { withdrawn: false }, select: { competitionId: true } } },
  });
  if (entries.length === 0) return fail("notFound");
  const todo = entries.filter((e) => e.status !== status);

  if (!can(user, "planning.manage")) {
    const comps = [...new Set(todo.flatMap((e) => e.participations.map((p) => p.competitionId)))];
    const seated = comps.length ? await seatedMap(comps) : {};
    if (comps.some((c) => seated[c])) return fail("needsOrganizer");
  }

  await db.$transaction(async (tx) => {
    for (const e of todo) {
      await tx.entry.update({ where: { id: e.id }, data: { status } });
      await writeAudit(tx, {
        actor: { type: "user", id: user.id, name: user.name },
        action: status === "WITHDRAWN" ? "entry.withdraw" : "entry.restore",
        entityType: "Entry",
        entityId: e.id,
        editionId: e.editionId,
        before: { status: e.status },
        after: { status },
        reason,
      });
    }
  });

  revalidatePath("/registration/entries");
  for (const e of todo) revalidatePath(`/registration/people/${e.personId}`);
  return { ok: true, count: todo.length };
}

const reissueSchema = z.object({ entryId: z.string().min(1), reason: z.string().trim().min(3).max(500) });

/** Organizer+ only. Hands out a fresh number from the category/edition counter; the old one is never reused. */
export async function reissueIndexNumber(input: z.input<typeof reissueSchema>): Promise<{ ok: true; indexNumber: string } | Fail> {
  const user = await requireCan("planning.manage");
  const parsed = reissueSchema.safeParse(input);
  if (!parsed.success) return fail("reasonRequired");

  const entry = await db.entry.findUnique({ where: { id: parsed.data.entryId }, include: { edition: true, ageCategory: true } });
  if (!entry) return fail("notFound");

  const indexNumber = await db.$transaction(async (tx) => {
    const key = sequenceKey(entry.edition.sequenceScope, entry.ageCategory.code);
    // Atomic per-edition counter row: the increment happens under the row lock.
    const counter = await tx.indexCounter.upsert({
      where: { editionId_scopeKey: { editionId: entry.editionId, scopeKey: key } },
      create: { editionId: entry.editionId, scopeKey: key, nextValue: 2 },
      update: { nextValue: { increment: 1 } },
    });
    const seq = counter.nextValue - 1;
    const next = formatIndexNumber(entry.edition.indexPattern, { year: entry.edition.year, categoryCode: entry.ageCategory.code, seq });
    await tx.entry.update({ where: { id: entry.id }, data: { indexNumber: next, indexSeq: seq } });
    await writeAudit(tx, {
      actor: { type: "user", id: user.id, name: user.name },
      action: "entry.reissueIndex",
      entityType: "Entry",
      entityId: entry.id,
      editionId: entry.editionId,
      before: { indexNumber: entry.indexNumber },
      after: { indexNumber: next },
      reason: parsed.data.reason,
    });
    return next;
  });

  revalidatePath("/registration/entries");
  return { ok: true, indexNumber };
}
