import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { assertCan, type Action, type Role } from "./permissions";

export type SessionUser = { id: string; name: string; email: string; role: Role; locale: string };

const RUST = process.env.RUST_API_URL ?? "http://127.0.0.1:3020";

/** The Rust API owns sessions; screens not yet moved to it ask it who is signed in. */
export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const cookie = (await headers()).get("cookie");
  if (!cookie?.includes("cm_session=")) return null;
  const res = await fetch(`${RUST}/api/auth/session`, { headers: { cookie }, cache: "no-store" });
  if (!res.ok) throw new Error(`session check failed: ${res.status}`);
  return ((await res.json()) as { user: SessionUser | null }).user;
});

/** For pages: redirects to /login when signed out. */
export async function requireUser(): Promise<SessionUser> {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u;
}

/** For Server Actions and route handlers: throws when signed out or not allowed. */
export async function requireCan(action: Action): Promise<SessionUser> {
  const u = await currentUser();
  assertCan(u, action);
  return u;
}
