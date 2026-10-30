import { NextResponse, type NextRequest } from "next/server";
import { zipSync } from "fflate";
import { ForbiddenError } from "@/lib/auth/permissions";
import { requireCan } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { currentEdition } from "@/lib/edition";
import { fileStem, parseRunLabel } from "@/domain";
import { renderPdf } from "@/lib/pdf/render";
import { signPrintToken } from "@/lib/pdf/token";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

const MAX_BATCHES = 60;

/** GET ?ids=a,b,c -> application/zip with one PDF per certificate batch (a run over 50 is several batches). */
export async function GET(req: NextRequest) {
  try {
    await requireCan("certificates.manage");
  } catch (e) {
    const forbidden = e instanceof ForbiddenError;
    return NextResponse.json({ error: forbidden ? "forbidden" : "unauthorized" }, { status: forbidden ? 403 : 401 });
  }
  const edition = await currentEdition();
  if (!edition) return NextResponse.json({ error: "noEdition" }, { status: 404 });
  const ids = [...new Set((req.nextUrl.searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  if (ids.length === 0 || ids.length > MAX_BATCHES) return NextResponse.json({ error: "badRequest" }, { status: 400 });

  const batches = await db.certificateBatch.findMany({ where: { id: { in: ids }, editionId: edition.id }, orderBy: { createdAt: "asc" }, select: { id: true, label: true } });
  if (batches.length !== ids.length) return NextResponse.json({ error: "notFound" }, { status: 404 });

  try {
    const files: Record<string, Uint8Array> = {};
    let n = 0;
    for (const b of batches) {
      const path = `/print/certificates/${b.id}`;
      const pdf = await renderPdf({ path, token: await signPrintToken({ path }), origin: req.nextUrl.origin });
      n += 1;
      files[`${String(n).padStart(2, "0")}-${fileStem(b.label, "certificates")}.pdf`] = new Uint8Array(pdf);
    }
    // PDFs are already compressed: store, don't deflate.
    const zip = zipSync(files, { level: 0 });
    const run = parseRunLabel(batches[0].label);
    const name = fileStem(run?.base || batches[0].label, "certificates");
    return new NextResponse(new Uint8Array(zip), {
      headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${name}.zip"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    console.error("certificate zip failed", e);
    return NextResponse.json({ error: "pdfFailed" }, { status: 500 });
  }
}
