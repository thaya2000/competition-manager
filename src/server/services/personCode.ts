import { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

// Arbitrary constant namespacing our advisory lock.
const PERSON_CODE_LOCK = 727_001;

/**
 * Next sequential person code (P-00001). A transaction-scoped advisory lock serialises
 * allocation, so two simultaneous registrations cannot read the same maximum.
 * The lock is held until the surrounding transaction commits.
 */
export async function allocatePersonCode(tx: Tx): Promise<string> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${PERSON_CODE_LOCK})`;
  const rows = await tx.$queryRaw<{ max: number | null }[]>`
    SELECT MAX(CAST(SUBSTRING("personCode" FROM 3) AS INTEGER))::int AS max
    FROM "Person" WHERE "personCode" ~ '^P-[0-9]+$'`;
  const next = (rows[0]?.max ?? 0) + 1;
  return `P-${String(next).padStart(5, "0")}`;
}
