import { redirect } from "next/navigation";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";

/** Page guard: signed in and allowed to configure the edition (data-entry users are redirected). */
export async function requireSetupUser() {
  const user = await requireUser();
  if (!can(user, "setup.manage")) redirect("/dashboard");
  return user;
}
