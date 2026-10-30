import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { UsersManager } from "@/components/admin/users-manager";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/states";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { listUsers, type UserRow } from "@/server/queries/users";

export default async function UsersPage() {
  const user = await requireUser();
  if (!can(user, "users.manage")) redirect("/dashboard");
  let users: UserRow[] | null = null;
  try { users = await listUsers(); } catch { users = null; }
  if (!users) {
    const t = await getTranslations("admin.users");
    return (<><PageHeader title={t("title")} /><ErrorState title={t("loadError")} description={t("loadErrorDesc")} /></>);
  }
  return <UsersManager users={users} currentUserId={user.id} />;
}
