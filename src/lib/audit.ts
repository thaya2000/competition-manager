import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

type Actor = { type: "user" | "judge" | "system"; id?: string; name?: string };

export type AuditInput = {
  actor: Actor;
  action: string; // "entry.create", "marksheet.unlock"
  entityType: string;
  entityId: string;
  editionId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string;
};

type Tx = Prisma.TransactionClient | typeof db;

const json = (v: unknown) => (v === undefined ? undefined : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue));

/** Append-only. Call inside the same transaction as the change it describes. */
export async function writeAudit(tx: Tx, e: AuditInput) {
  await tx.auditLog.create({
    data: {
      actorType: e.actor.type,
      actorId: e.actor.id,
      actorName: e.actor.name,
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId,
      editionId: e.editionId ?? undefined,
      before: json(e.before),
      after: json(e.after),
      reason: e.reason,
    },
  });
}

/** Run `fn` in a transaction and audit the result it returns. */
export async function withAudit<T>(
  actor: Actor,
  meta: Omit<AuditInput, "actor" | "entityId" | "before" | "after"> & { entityId?: string },
  fn: (tx: Prisma.TransactionClient) => Promise<{ result: T; entityId?: string; before?: unknown; after?: unknown }>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    const { result, entityId, before, after } = await fn(tx);
    await writeAudit(tx, { ...meta, actor, entityId: entityId ?? meta.entityId ?? "-", before, after });
    return result;
  });
}
