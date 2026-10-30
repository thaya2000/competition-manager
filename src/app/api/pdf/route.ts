import { NextResponse, type NextRequest } from "next/server";
import { ForbiddenError } from "@/lib/auth/permissions";
import { requireCan } from "@/lib/auth/session";
import { buildPrintPath, printParamsSchema } from "@/lib/pdf/params";
import { renderPdf } from "@/lib/pdf/render";
import { signPrintToken } from "@/lib/pdf/token";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** POST { kind, scope, id?, edition, locale } -> application/pdf. Certificates call renderPdf() directly. */
export async function POST(req: NextRequest) {
  try {
    await requireCan("planning.manage");
  } catch (e) {
    const forbidden = e instanceof ForbiddenError;
    return NextResponse.json({ error: forbidden ? "forbidden" : "unauthorized" }, { status: forbidden ? 403 : 401 });
  }
  const parsed = printParamsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "badRequest" }, { status: 400 });

  try {
    const path = buildPrintPath(parsed.data);
    const token = await signPrintToken({ path });
    const pdf = await renderPdf({ path, token, origin: req.nextUrl.origin });
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${parsed.data.kind}-${parsed.data.scope}-${parsed.data.locale}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("pdf render failed", e);
    return NextResponse.json({ error: "pdfFailed" }, { status: 500 });
  }
}
