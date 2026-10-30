import { NextResponse, type NextRequest } from "next/server";

// Staff area is everything except these public prefixes. Real authorization is
// re-checked in every page/action (requireUser / requireCan); this is the fast redirect.
const PUBLIC = ["/login", "/judge", "/board", "/results", "/public", "/api/board", "/verify", "/print", "/api/auth", "/api/pdf", "/_next", "/fonts", "/images", "/favicon.ico"];

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"))) return NextResponse.next();
  const hasSession = req.cookies.has("authjs.session-token") || req.cookies.has("__Secure-authjs.session-token");
  if (!hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!.*\\..*).*)"] };
