import type { EntrySource, Prisma } from "@prisma/client";
import { normalizeName } from "@/domain";
import { writeAudit } from "@/lib/audit";
import type { ParsedRegistration } from "@/components/register/schema";
import { allocateIndex } from "./indexNumber";
import { allocatePersonCode } from "./personCode";

type Tx = Prisma.TransactionClient;

export type RegisterContext = {
  editionId: string;
  actor: { id?: string; name?: string };
  source?: EntrySource;
  importBatchId?: string | null;
};

export type RegisterFailure = {
  ok: false;
  error: "edition" | "category" | "competitions" | "personNotFound" | "alreadyRegistered";
  entryId?: string;
};

export type RegisterSuccess = {
  ok: true;
  entryId: string;
  indexNumber: string;
  personId: string;
  personCode: string;
  personCreated: boolean;
  personName: string;
};

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Creates (or links) the person and creates the year's entry with its participations.
 * Runs inside the caller's transaction; all checks happen before the first write so a
 * failure result leaves nothing behind. Shared by the register form and the import wizard.
 */
export async function registerEntry(
  tx: Tx,
  input: ParsedRegistration,
  ctx: RegisterContext,
): Promise<RegisterSuccess | RegisterFailure> {
  const edition = await tx.edition.findUnique({ where: { id: ctx.editionId } });
  if (!edition || edition.status === "ARCHIVED") return { ok: false, error: "edition" };

  const category = await tx.ageCategory.findFirst({ where: { id: input.ageCategoryId, editionId: edition.id } });
  if (!category) return { ok: false, error: "category" };

  const competitionIds = [...new Set(input.competitionIds)];
  const competitions = await tx.competition.findMany({
    where: { id: { in: competitionIds }, ageCategoryId: category.id },
    select: { id: true },
  });
  if (competitions.length !== competitionIds.length) return { ok: false, error: "competitions" };

  const existingPerson = input.personId ? await tx.person.findUnique({ where: { id: input.personId } }) : null;
  if (input.personId && !existingPerson) return { ok: false, error: "personNotFound" };

  if (existingPerson) {
    const dup = await tx.entry.findUnique({
      where: { editionId_personId: { editionId: edition.id, personId: existingPerson.id } },
      select: { id: true },
    });
    if (dup) return { ok: false, error: "alreadyRegistered", entryId: dup.id };
  }

  const p = input.person;
  const actor = { type: "user" as const, id: ctx.actor.id, name: ctx.actor.name };
  const personData = {
    firstName: p.firstName,
    lastName: p.lastName,
    firstNameTa: p.firstNameTa ?? null,
    lastNameTa: p.lastNameTa ?? null,
    dateOfBirth: toDate(p.dateOfBirth),
    phone: p.phone ?? null,
    guardianName: p.guardianName ?? null,
    guardianPhone: p.guardianPhone ?? null,
    address: p.address ?? null,
    firstNameNorm: normalizeName(p.firstName),
    lastNameNorm: normalizeName(p.lastName),
  };

  let personId: string;
  let personCode: string;
  let personCreated = false;
  if (existingPerson) {
    personId = existingPerson.id;
    personCode = existingPerson.personCode;
    const fields = ["firstName", "lastName", "firstNameTa", "lastNameTa", "phone", "guardianName", "guardianPhone", "address"] as const;
    const changed =
      fields.some((f) => (existingPerson[f] ?? null) !== personData[f]) ||
      iso(existingPerson.dateOfBirth) !== p.dateOfBirth;
    if (changed) {
      await tx.person.update({ where: { id: personId }, data: personData });
      await writeAudit(tx, {
        actor,
        action: "person.update",
        entityType: "Person",
        entityId: personId,
        editionId: edition.id,
        before: { ...existingPerson, dateOfBirth: iso(existingPerson.dateOfBirth) },
        after: { ...personData, dateOfBirth: p.dateOfBirth },
      });
    }
  } else {
    personCode = await allocatePersonCode(tx);
    const created = await tx.person.create({ data: { ...personData, personCode } });
    personId = created.id;
    personCreated = true;
    await writeAudit(tx, {
      actor,
      action: "person.create",
      entityType: "Person",
      entityId: personId,
      editionId: edition.id,
      after: { personCode, ...personData, dateOfBirth: p.dateOfBirth },
    });
  }

  const { indexNumber, seq } = await allocateIndex(tx, edition, category);
  const entry = await tx.entry.create({
    data: {
      editionId: edition.id,
      personId,
      ageCategoryId: category.id,
      indexNumber,
      indexSeq: seq,
      school: input.school,
      grade: input.grade,
      certificateLocale: input.certificateLocale,
      notes: input.notes ?? null,
      source: ctx.source ?? "MANUAL",
      importBatchId: ctx.importBatchId ?? null,
      createdById: ctx.actor.id ?? null,
      participations: { create: competitionIds.map((competitionId) => ({ competitionId })) },
    },
  });
  await writeAudit(tx, {
    actor,
    action: "entry.create",
    entityType: "Entry",
    entityId: entry.id,
    editionId: edition.id,
    after: {
      indexNumber,
      personId,
      personCode,
      ageCategory: category.code,
      school: input.school,
      grade: input.grade,
      competitionIds,
      source: ctx.source ?? "MANUAL",
    },
  });

  return {
    ok: true,
    entryId: entry.id,
    indexNumber,
    personId,
    personCode,
    personCreated,
    personName: `${p.firstName} ${p.lastName}`,
  };
}
