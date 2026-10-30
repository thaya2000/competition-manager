"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { fieldErrors, schemeInputSchema, type SchemeInput, type SchemeUsage } from "@/components/schemes/schema";
import { schemeUsage } from "@/server/queries/schemes";

export type SaveResult =
  | { ok: true; id: string; copied: boolean; repointedCompetitions: number; repointedRounds: number }
  | { ok: false; error: "invalid"; fields: Record<string, string> }
  | { ok: false; error: "notFound" | "noEdition" | "failed" }
  | { ok: false; error: "needsCopy"; usage: SchemeUsage; repoint: { competitions: number; rounds: number } };

type Row = ReturnType<typeof schemeInputSchema.parse>["criteria"][number];
const criterionData = (c: Row, i: number) => ({
  name: c.name,
  nameTa: c.nameTa || null,
  description: c.description || null,
  maxMarks: c.maxMarks,
  step: c.step,
  sortOrder: i,
});

const snapshot = (s: { name: string; nameTa: string | null; criteria: { name: string; maxMarks: unknown; step: unknown }[] }) => ({
  name: s.name,
  nameTa: s.nameTa,
  criteria: s.criteria.map((c) => ({ name: c.name, max: Number(c.maxMarks), step: Number(c.step) })),
});

/** A name not yet used in the edition: "Base (v2)", "Base (v3)", ... */
async function freeName(tx: Prisma.TransactionClient, editionId: string, base: string, suffix: (n: number) => string) {
  const taken = new Set((await tx.markingScheme.findMany({ where: { editionId }, select: { name: true } })).map((s) => s.name));
  for (let n = 2; ; n++) {
    const candidate = `${base}${suffix(n)}`;
    if (!taken.has(candidate)) return candidate;
  }
}

function touch(id?: string) {
  revalidatePath("/setup/schemes");
  if (id) revalidatePath(`/setup/schemes/${id}`);
}

export async function saveScheme(input: SchemeInput): Promise<SaveResult> {
  const parsed = schemeInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fields: fieldErrors(parsed.error) };
  const user = await requireCan("setup.manage");
  const { id, name, nameTa, criteria, confirmCopy } = parsed.data;
  const t = await getTranslations("schemes");
  const actor = { type: "user" as const, id: user.id, name: user.name };

  try {
    const res = await db.$transaction(async (tx): Promise<SaveResult> => {
      if (!id) {
        const edition = await currentEdition();
        if (!edition) return { ok: false, error: "noEdition" };
        const created = await tx.markingScheme.create({
          data: { editionId: edition.id, name, nameTa: nameTa || null, criteria: { create: criteria.map(criterionData) } },
          include: { criteria: true },
        });
        await writeAudit(tx, { actor, action: "scheme.create", entityType: "MarkingScheme", entityId: created.id, editionId: edition.id, after: snapshot(created) });
        return { ok: true, id: created.id, copied: false, repointedCompetitions: 0, repointedRounds: 0 };
      }

      const existing = await tx.markingScheme.findUnique({ where: { id }, include: { criteria: true } });
      if (!existing) return { ok: false, error: "notFound" };
      const u = await schemeUsage(tx, id);
      const locked = u.usage.lockedCompetitions > 0 || u.usage.lockedRounds > 0;

      if (locked) {
        if (!confirmCopy) {
          return { ok: false, error: "needsCopy", usage: u.usage, repoint: { competitions: u.freeCompetitionIds.length, rounds: u.freeRoundIds.length } };
        }
        // Copy-on-write: the marked rounds keep the old scheme untouched.
        const newName = name === existing.name ? await freeName(tx, existing.editionId, name, (n) => t("versionSuffix", { n })) : name;
        const copy = await tx.markingScheme.create({
          data: { editionId: existing.editionId, name: newName, nameTa: nameTa || null, criteria: { create: criteria.map(criterionData) } },
          include: { criteria: true },
        });
        if (u.freeCompetitionIds.length) await tx.competition.updateMany({ where: { id: { in: u.freeCompetitionIds } }, data: { markingSchemeId: copy.id } });
        if (u.freeRoundIds.length) await tx.round.updateMany({ where: { id: { in: u.freeRoundIds } }, data: { schemeOverrideId: copy.id } });
        await writeAudit(tx, {
          actor, action: "scheme.version", entityType: "MarkingScheme", entityId: copy.id, editionId: existing.editionId,
          before: { fromSchemeId: existing.id, ...snapshot(existing) },
          after: { ...snapshot(copy), repointedCompetitionIds: u.freeCompetitionIds, repointedRoundIds: u.freeRoundIds },
        });
        return { ok: true, id: copy.id, copied: true, repointedCompetitions: u.freeCompetitionIds.length, repointedRounds: u.freeRoundIds.length };
      }

      // No marks anywhere: safe to edit in place.
      const keep = criteria.map((c) => c.id).filter((x): x is string => !!x);
      const known = new Set(existing.criteria.map((c) => c.id));
      await tx.criterion.deleteMany({ where: { schemeId: id, id: { notIn: keep } } });
      await tx.markingScheme.update({ where: { id }, data: { name, nameTa: nameTa || null } });
      for (const [i, c] of criteria.entries()) {
        if (c.id && known.has(c.id)) await tx.criterion.update({ where: { id: c.id }, data: criterionData(c, i) });
        else await tx.criterion.create({ data: { schemeId: id, ...criterionData(c, i) } });
      }
      const after = await tx.markingScheme.findUniqueOrThrow({ where: { id }, include: { criteria: { orderBy: { sortOrder: "asc" } } } });
      await writeAudit(tx, { actor, action: "scheme.update", entityType: "MarkingScheme", entityId: id, editionId: existing.editionId, before: snapshot(existing), after: snapshot(after) });
      return { ok: true, id, copied: false, repointedCompetitions: 0, repointedRounds: 0 };
    });
    if (res.ok) touch(res.id);
    return res;
  } catch {
    return { ok: false, error: "failed" };
  }
}

export type DuplicateResult = { ok: true; id: string } | { ok: false; error: "notFound" | "failed" };

export async function duplicateScheme(schemeId: string): Promise<DuplicateResult> {
  const user = await requireCan("setup.manage");
  const t = await getTranslations("schemes");
  try {
    const res = await db.$transaction(async (tx): Promise<DuplicateResult> => {
      const src = await tx.markingScheme.findUnique({ where: { id: schemeId }, include: { criteria: { orderBy: { sortOrder: "asc" } } } });
      if (!src) return { ok: false, error: "notFound" };
      const name = await freeName(tx, src.editionId, src.name, (n) => (n === 2 ? t("copySuffix") : t("copySuffixN", { n })));
      const copy = await tx.markingScheme.create({
        data: {
          editionId: src.editionId,
          name,
          nameTa: src.nameTa,
          criteria: { create: src.criteria.map((c) => ({ name: c.name, nameTa: c.nameTa, description: c.description, maxMarks: c.maxMarks, step: c.step, sortOrder: c.sortOrder })) },
        },
        include: { criteria: true },
      });
      await writeAudit(tx, {
        actor: { type: "user", id: user.id, name: user.name },
        action: "scheme.duplicate", entityType: "MarkingScheme", entityId: copy.id, editionId: src.editionId,
        before: { fromSchemeId: src.id }, after: snapshot(copy),
      });
      return { ok: true, id: copy.id };
    });
    if (res.ok) touch();
    return res;
  } catch {
    return { ok: false, error: "failed" };
  }
}

export type DeleteResult = { ok: true } | { ok: false; error: "notFound" | "inUse" | "failed" };

export async function deleteScheme(schemeId: string): Promise<DeleteResult> {
  const user = await requireCan("setup.manage");
  try {
    const res = await db.$transaction(async (tx): Promise<DeleteResult> => {
      const s = await tx.markingScheme.findUnique({ where: { id: schemeId }, include: { criteria: true, _count: { select: { competitions: true, rounds: true } } } });
      if (!s) return { ok: false, error: "notFound" };
      if (s._count.competitions > 0 || s._count.rounds > 0) return { ok: false, error: "inUse" };
      await tx.markingScheme.delete({ where: { id: schemeId } });
      await writeAudit(tx, { actor: { type: "user", id: user.id, name: user.name }, action: "scheme.delete", entityType: "MarkingScheme", entityId: schemeId, editionId: s.editionId, before: snapshot(s) });
      return { ok: true };
    });
    if (res.ok) touch();
    return res;
  } catch {
    return { ok: false, error: "failed" };
  }
}
