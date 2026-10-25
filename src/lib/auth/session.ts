import { redirect } from "next/navigation";
import { auth } from "./config";
import { assertCan, type Action, type Role } from "./permissions";

export type SessionUser = { id: string; name: string; email: string; role: Role; locale: string };

export async function currentUser(): Promise<SessionUser | null> {
  const s = await auth();
  return s?.user ? (s.user as unknown as SessionUser) : null;
}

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
