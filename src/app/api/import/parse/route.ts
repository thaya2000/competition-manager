import { guessMapping } from "@/domain/import";
import { requireCan } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { findBatchByHash } from "@/server/services/importer";
import { MAX_BYTES, MAX_ROWS, parseImportFile } from "@/server/services/importFile";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const err = (error: string, status = 400) => Response.json({ ok: false, error }, { status });

/** Multipart upload (field "file"). Parsing happens here so Server Action body limits never apply. */
export async function POST(req: Request) {
  try {
    await requireCan("registration.write");
  } catch {
    return err("forbidden", 403);
  }
  const edition = await currentEdition();
  if (!edition) return err("noEdition", 404);

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return err("noFile");
  if (!/\.(xlsx|csv)$/i.test(file.name)) return err("type");
  if (file.size > MAX_BYTES) return err("size", 413);

  try {
    const parsed = await parseImportFile(file.name, Buffer.from(await file.arrayBuffer()));
    if (parsed.headers.length === 0 || parsed.rows.length === 0) return err("empty");
    if (parsed.rows.length > MAX_ROWS) return err("tooManyRows", 413);
    const batch = await findBatchByHash(edition.id, parsed.fileHash);
    const status = (batch?.report as { status?: string } | null)?.status;
    return Response.json({
      ok: true,
      fileName: file.name,
      fileHash: parsed.fileHash,
      headers: parsed.headers,
      rows: parsed.rows,
      mapping: guessMapping(parsed.headers),
      existing: batch ? { batchId: batch.id, status: status === "DONE" ? "DONE" : "RUNNING" } : null,
    });
  } catch {
    return err("unreadable", 422);
  }
}
