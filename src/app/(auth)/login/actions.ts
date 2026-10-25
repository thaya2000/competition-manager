"use server";

import { headers } from "next/headers";
import { AuthError } from "next-auth";
import { signIn } from "@/lib/auth/config";
import { hitRateLimit } from "@/lib/rateLimit";

export async function loginAction(email: string, password: string): Promise<"ok" | "invalid" | "limited"> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (await hitRateLimit(`login:${ip}`, 10, 10 * 60_000)) return "limited";
  try {
    await signIn("credentials", { email: email.toLowerCase().trim(), password, redirect: false });
    return "ok";
  } catch (e) {
    if (e instanceof AuthError) return "invalid";
    throw e;
  }
}
