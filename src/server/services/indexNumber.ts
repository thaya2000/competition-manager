import { Prisma } from "@prisma/client";
import { formatIndexNumber, sequenceKey, type SequenceScope } from "@/domain";

type Tx = Prisma.TransactionClient;

export type IndexEdition = { id: string; year: number; indexPattern: string; sequenceScope: SequenceScope };
export type IndexCategory = { id: string; code: string };

/**
 * Hands out the next index number for an edition. Must be called inside the registration
 * transaction: the single INSERT ... ON CONFLICT DO UPDATE takes a row lock on the counter,
 * so concurrent registrations serialise on it and can never receive the same sequence.
 * A rolled-back registration releases its number only because the increment rolls back with it,
 * so issued numbers are never reused.
 *
 * On first use the counter is seeded from the highest existing indexSeq in scope, so data that
 * was created before the counter existed (seed, import) is respected.
 */
export async function allocateIndex(tx: Tx, edition: IndexEdition, category: IndexCategory) {
  const key = sequenceKey(edition.sequenceScope, category.code);
  const scopeFilter =
    edition.sequenceScope === "CATEGORY"
      ? Prisma.sql`AND "ageCategoryId" = ${category.id}`
      : Prisma.empty;
  const rows = await tx.$queryRaw<{ seq: number }[]>(Prisma.sql`
    INSERT INTO "IndexCounter" ("editionId", "scopeKey", "nextValue")
    VALUES (
      ${edition.id}, ${key},
      (SELECT COALESCE(MAX("indexSeq"), 0) FROM "Entry" WHERE "editionId" = ${edition.id} ${scopeFilter}) + 2
    )
    ON CONFLICT ("editionId", "scopeKey")
    DO UPDATE SET "nextValue" = "IndexCounter"."nextValue" + 1
    RETURNING ("IndexCounter"."nextValue" - 1)::int AS seq
  `);
  const seq = Number(rows[0].seq);
  const indexNumber = formatIndexNumber(edition.indexPattern, {
    year: edition.year,
    categoryCode: category.code,
    seq,
  });
  return { indexNumber, seq };
}
