"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { signOut } from "@/lib/auth/config";
import { currentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { EDITION_COOKIE } from "@/lib/edition";
import { LOCALE_COOKIE } from "@/i18n/request";

const YEAR = 60 * 60 * 24 * 365;

export async function setLocale(locale: "en" | "ta") {
  const l = locale === "ta" ? "ta" : "en";
  (await cookies()).set(LOCALE_COOKIE, l, { path: "/", maxAge: YEAR, sameSite: "lax" });
  const u = await currentUser();
  if (u) await db.user.update({ where: { id: u.id }, data: { locale: l } });
  revalidatePath("/", "layout");
}

export async function setEdition(editionId: string) {
  const u = await currentUser();
  if (!u) return;
  const e = await db.edition.findUnique({ where: { id: editionId }, select: { id: true } });
  if (!e) return;
  (await cookies()).set(EDITION_COOKIE, e.id, { path: "/", maxAge: YEAR, sameSite: "lax" });
  revalidatePath("/", "layout");
}

export async function logout() {
  await signOut({ redirectTo: "/login" });
}
