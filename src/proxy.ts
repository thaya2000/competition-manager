import { NextResponse, type NextRequest } from "next/server";

// Staff area is everything except these public prefixes. Real authorization is checked by the
// API on every call (/api decides for itself: judges and visitors use it too); this is the fast redirect.
const PUBLIC = ["/login", "/judge", "/board", "/results", "/public", "/verify", "/print", "/api", "/_next", "/fonts", "/images", "/favicon.ico"];

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"))) return NextResponse.next();
  const hasSession = req.cookies.has("cm_session");
  if (!hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!.*\\..*).*)"] };
