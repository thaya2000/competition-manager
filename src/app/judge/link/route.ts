import { NextResponse, type NextRequest } from "next/server";
import { signInJudge } from "@/lib/judge/signin";

/** QR link target: signs the judge in (cookies are set from a route handler), then redirects. */
export async function GET(req: NextRequest) {
  const t = req.nextUrl.searchParams.get("t") ?? "";
  const res = await signInJudge("token", t);
  const to = req.nextUrl.clone();
  to.search = "";
  if (res.ok) {
    to.pathname = "/judge/rounds";
  } else {
    to.pathname = "/judge";
    to.searchParams.set("e", res.error);
  }
  return NextResponse.redirect(to);
}
