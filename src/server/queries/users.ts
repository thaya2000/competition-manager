import { db } from "@/lib/db";

export type UserRow = {
  id: string; name: string; email: string; role: "ADMIN" | "ORGANIZER" | "DATA_ENTRY";
  locale: string; active: boolean; lastLoginAt: Date | null; createdAt: Date;
};

export async function listUsers(): Promise<UserRow[]> {
  return db.user.findMany({
    select: { id: true, name: true, email: true, role: true, locale: true, active: true, lastLoginAt: true, createdAt: true },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
}
