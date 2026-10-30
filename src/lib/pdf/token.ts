import { SignJWT, jwtVerify } from "jose";

const TTL_SECONDS = 120;

function secret() {
  const s = process.env.PDF_TOKEN_SECRET ?? process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET (or PDF_TOKEN_SECRET) is required to sign print tokens");
  return new TextEncoder().encode(s);
}

/**
 * Canonical form of a print URL used to bind a token to exactly one document:
 * pathname + query sorted by key, without `token` and view-only params (`bare`).
 */
export function canonicalPrintPath(pathname: string, params: URLSearchParams | Record<string, string | string[] | undefined>): string {
  const entries: [string, string][] = [];
  if (params instanceof URLSearchParams) params.forEach((v, k) => entries.push([k, v]));
  else for (const [k, v] of Object.entries(params)) if (v !== undefined) entries.push([k, Array.isArray(v) ? v[0] : v]);
  const q = new URLSearchParams(entries.filter(([k]) => k !== "token" && k !== "bare").sort(([a], [b]) => a.localeCompare(b)));
  const s = q.toString();
  return s ? `${pathname}?${s}` : pathname;
}

/** Short-lived token that lets headless Chromium open one print path without the user's cookie. */
export async function signPrintToken(opts: { path: string; ttlSeconds?: number }): Promise<string> {
  const url = new URL(opts.path, "http://x");
  const bound = canonicalPrintPath(url.pathname, url.searchParams);
  return new SignJWT({ p: bound })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${opts.ttlSeconds ?? TTL_SECONDS}s`)
    .sign(secret());
}

/** True when the token is valid, unexpired and was issued for exactly this print path. */
export async function verifyPrintToken(token: string | undefined, path: string): Promise<boolean> {
  if (!token) return false;
  try {
    const url = new URL(path, "http://x");
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    return payload.p === canonicalPrintPath(url.pathname, url.searchParams);
  } catch {
    return false;
  }
}
