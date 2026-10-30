"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { IMPORT_FIELDS, type ImportRowResult, type RawRow } from "@/domain/import";
import { requireCan } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { CHUNK_SIZE, commitChunk, finishBatch, previewRows, startBatch, type ReportRow } from "@/server/services/importer";

type Fail = { ok: false; error: "validation" | "noEdition" | "failed" | "batch" | "archived" };

const rawRow = z.object(
  Object.fromEntries(IMPORT_FIELDS.map((f) => [f, z.string().max(1000).default("")])) as Record<(typeof IMPORT_FIELDS)[number], z.ZodDefault<z.ZodString>>,
);
const index = z.number().int().min(0).max(1_000_000);

const validateSchema = z.object({
  rows: z.array(z.object({ index, raw: rawRow })).min(1).max(CHUNK_SIZE),
});

/** Validates and matches a chunk of rows (inline fixes send a single row). */
export async function validateRowsAction(input: z.input<typeof validateSchema>): Promise<{ ok: true; rows: ImportRowResult[] } | Fail> {
  const parsed = validateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "validation" };
  await requireCan("registration.write");
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "noEdition" };
  try {
    return { ok: true, rows: await previewRows(edition.id, parsed.data.rows as { index: number; raw: RawRow }[]) };
  } catch {
    return { ok: false, error: "failed" };
  }
}

const startSchema = z.object({
  fileName: z.string().min(1).max(255),
  fileHash: z.string().regex(/^[0-9a-f]{64}$/),
  rowCount: z.number().int().min(1).max(20_000),
});

/** Creates the batch, or returns the one already made for the same file (idempotent by hash). */
export async function startImportAction(
  input: z.input<typeof startSchema>,
): Promise<{ ok: true; batchId: string; existing: "RUNNING" | "DONE" | null } | Fail> {
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "validation" };
  const user = await requireCan("registration.write");
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "noEdition" };
  if (edition.status === "ARCHIVED") return { ok: false, error: "archived" };
  const r = await startBatch(edition.id, { id: user.id, name: user.name }, parsed.data);
  return { ok: true, ...r };
}

const decision = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("new") }),
  z.object({ kind: z.literal("person"), personId: z.string().min(1) }),
  z.object({ kind: z.literal("row"), rowIndex: index }),
]);

const chunkSchema = z.object({
  batchId: z.string().min(1),
  rows: z.array(z.object({ index, raw: rawRow, decision })).min(1).max(CHUNK_SIZE),
  knownPersons: z.record(z.string(), z.string()).default({}),
});

/** One transaction per call (max 200 rows). Safe to repeat. */
export async function commitChunkAction(
  input: z.input<typeof chunkSchema>,
): Promise<{ ok: true; rows: ReportRow[]; persons: Record<number, string> } | Fail> {
  const parsed = chunkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "validation" };
  const user = await requireCan("registration.write");
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "noEdition" };
  const known = Object.fromEntries(Object.entries(parsed.data.knownPersons).map(([k, v]) => [Number(k), v]));
  try {
    const r = await commitChunk(edition.id, parsed.data.batchId, parsed.data.rows as Parameters<typeof commitChunk>[2], known, { id: user.id, name: user.name });
    if (!r.ok) return { ok: false, error: "batch" };
    return { ok: true, rows: r.rows, persons: r.persons };
  } catch {
    return { ok: false, error: "failed" };
  }
}

export async function finishImportAction(input: { batchId: string }): Promise<{ ok: true } | Fail> {
  const parsed = z.object({ batchId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "validation" };
  const user = await requireCan("registration.write");
  const edition = await currentEdition();
  if (!edition) return { ok: false, error: "noEdition" };
  const b = await finishBatch(edition.id, parsed.data.batchId, { id: user.id, name: user.name });
  if (!b) return { ok: false, error: "batch" };
  revalidatePath("/registration/entries");
  revalidatePath("/registration/people");
  revalidatePath("/registration/import");
  revalidatePath("/dashboard");
  return { ok: true };
}
