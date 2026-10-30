import { NextResponse, type NextRequest } from "next/server";
import { ForbiddenError } from "@/lib/auth/permissions";
import { requireCan } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { renderPdf } from "@/lib/pdf/render";
import { signPrintToken } from "@/lib/pdf/token";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** GET -> PDF of one certificate batch (<= 50 certificates). */
export async function GET(req: NextRequest, ctx: { params: Promise<{ batchId: string }> }) {
  try {
    await requireCan("certificates.manage");
  } catch (e) {
    const forbidden = e instanceof ForbiddenError;
    return NextResponse.json({ error: forbidden ? "forbidden" : "unauthorized" }, { status: forbidden ? 403 : 401 });
  }
  const { batchId } = await ctx.params;
  const batch = await db.certificateBatch.findUnique({ where: { id: batchId }, select: { label: true } });
  if (!batch) return NextResponse.json({ error: "notFound" }, { status: 404 });
  try {
    const path = `/print/certificates/${batchId}`;
    const pdf = await renderPdf({ path, token: await signPrintToken({ path }), origin: req.nextUrl.origin });
    const name = (batch.label ?? "certificates").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 60) || "certificates";
    return new NextResponse(new Uint8Array(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}.pdf"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    console.error("certificate pdf failed", e);
    return NextResponse.json({ error: "pdfFailed" }, { status: 500 });
  }
}
