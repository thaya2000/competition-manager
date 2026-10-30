import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { getBoardSnapshot } from "@/server/queries/dashboard";

export const dynamic = "force-dynamic";

/** Published results only, never scores. Public when the edition allows it, otherwise staff only. */
export async function GET() {
  const edition = await currentEdition();
  if (!edition) return NextResponse.json({ error: "no-edition" }, { status: 404 });
  if (!edition.publicResultsEnabled && !(await currentUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await getBoardSnapshot(edition), { headers: { "Cache-Control": "no-store" } });
}
