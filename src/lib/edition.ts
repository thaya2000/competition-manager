import { cookies } from "next/headers";
import { db } from "@/lib/db";

export const EDITION_COOKIE = "cm_edition";

/** Current edition: cookie choice, else the newest non-archived, else the newest. */
export async function currentEdition() {
  const id = (await cookies()).get(EDITION_COOKIE)?.value;
  if (id) {
    const e = await db.edition.findUnique({ where: { id } });
    if (e) return e;
  }
  const all = await db.edition.findMany({ orderBy: { year: "desc" } });
  return all.find((e) => e.status !== "ARCHIVED") ?? all[0] ?? null;
}
