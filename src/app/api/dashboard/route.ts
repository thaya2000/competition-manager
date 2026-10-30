import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/permissions";
import { currentEdition } from "@/lib/edition";
import { getDashboardSnapshot } from "@/server/queries/dashboard";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!can(user, "dashboard.view")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const edition = await currentEdition();
  if (!edition) return NextResponse.json({ error: "no-edition" }, { status: 404 });
  const snapshot = await getDashboardSnapshot(edition, { canApprove: can(user, "winners.approve") });
  return NextResponse.json(snapshot, { headers: { "Cache-Control": "no-store" } });
}
