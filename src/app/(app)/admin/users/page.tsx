"use client";

import { UsersManager } from "@/components/admin/users-manager";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import type { UserRow } from "@/lib/api/admin";

function Users() {
  const users = useApi<{ items: UserRow[] }>("/api/users/list-users");
  const session = useApi<{ user: { id: string } | null }>("/api/auth/session");
  return <Loaded query={session}>{(s) => <Loaded query={users}>{(u) => <UsersManager users={u!.items} currentUserId={s!.user!.id} />}</Loaded>}</Loaded>;
}

export default function UsersPage() {
  return <StaffPage need="users.manage">{() => <Users />}</StaffPage>;
}
