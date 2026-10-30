"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { findDuplicates } from "@/domain";
import { requireCan } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { currentEdition } from "@/lib/edition";
import { personInputSchema, registrationInputSchema, type RegistrationInput } from "@/components/register/schema";
import {
  duplicateCandidates, getPersonMatch, searchPeople, searchSchools,
  type PersonDetails, type PersonMatch,
} from "@/server/queries/people-search";
import { registerEntry } from "@/server/services/registrationCore";

export type CreateRegistrationResult =
  | {
      ok: true;
      entryId: string;
      indexNumber: string;
      personId: string;
      personCode: string;
      personName: string;
    }
  | {
      ok: false;
      error: "validation" | "noEdition" | "edition" | "category" | "competitions" | "personNotFound" | "alreadyRegistered" | "failed";
      /** Field paths (e.g. "person.dateOfBirth", "school") that failed validation. */
      fields?: string[];
      entryId?: string;
    };

/**
 * Registers one participant for the current edition: creates or updates the person, allocates
 * the index number and creates the entry with its participations, all in one audited transaction.
 * The import wizard should call `registerEntry` (services/registrationCore) inside its own
 * transaction for batch work; this action is the single-entry path.
 */
export async function createRegistration(input: RegistrationInput): Promise<CreateRegistrationResult> {
  const parsed = registrationInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "validation", fields: [...new Set(parsed.error.issues.map((i) => i.path.join(".")))] };
  }
  const user = await requireCan("registration.write");
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "noEdition" };

  try {
    const result = await db.$transaction(
      (tx) => registerEntry(tx, parsed.data, { editionId: edition.id, actor: { id: user.id, name: user.name }, source: "MANUAL" }),
      { timeout: 15_000 },
    );
    if (!result.ok) return result;
    revalidatePath("/registration/entries");
    revalidatePath("/registration/people");
    revalidatePath("/dashboard");
    return {
      ok: true,
      entryId: result.entryId,
      indexNumber: result.indexNumber,
      personId: result.personId,
      personCode: result.personCode,
      personName: result.personName,
    };
  } catch (e) {
    // Two staff saving the same person at once: the loser hits the one-entry-per-edition constraint.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { ok: false, error: "alreadyRegistered" };
    }
    console.error("createRegistration failed", e);
    return { ok: false, error: "failed" };
  }
}

export async function searchPeopleAction(query: string): Promise<PersonMatch[]> {
  await requireCan("registration.write");
  const edition = await currentEdition();
  return searchPeople(String(query ?? "").slice(0, 100), { editionId: edition?.id });
}

export async function searchSchoolsAction(query: string): Promise<string[]> {
  await requireCan("registration.write");
  return searchSchools(String(query ?? "").slice(0, 100));
}

export type DuplicateCheck = { exact: PersonDetails[]; likely: PersonDetails[] };

/** Soft check while typing a new person; never blocks saving. */
export async function checkDuplicatesAction(input: unknown): Promise<DuplicateCheck> {
  await requireCan("registration.write");
  const parsed = personInputSchema.pick({ firstName: true, lastName: true, dateOfBirth: true, phone: true }).safeParse(input);
  if (!parsed.success) return { exact: [], likely: [] };
  const p = parsed.data;
  const pool = await duplicateCandidates({ ...p, dateOfBirth: p.dateOfBirth });
  const { exact, likely } = findDuplicates({ ...p, dateOfBirth: p.dateOfBirth }, pool);
  return { exact, likely };
}

/** Full match (with last-year info) for a person picked from a duplicate warning. */
export async function getPersonMatchAction(id: string): Promise<PersonMatch | null> {
  await requireCan("registration.write");
  const edition = await currentEdition();
  return getPersonMatch(String(id), edition?.id);
}
