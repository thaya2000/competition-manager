import { headers } from "next/headers";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { hitRateLimit } from "@/lib/rateLimit";
import { hashCode, hashLinkToken, normalizeCode } from "@/lib/judge/codes";
import { startJudgeSession } from "@/lib/judge/session";

export type SignInResult = { ok: true } | { ok: false; error: "invalid" | "rate" | "expired" | "revoked" | "notYet" };

const MAX_ATTEMPTS = 10;
const WINDOW_MS = 10 * 60 * 1000;

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

/** Shared by the code form (server action) and the QR link (route handler). */
export async function signInJudge(kind: "code" | "token", raw: string): Promise<SignInResult> {
  const value = kind === "code" ? normalizeCode(raw) : raw.trim();
  if (!value || value.length > 200) return { ok: false, error: "invalid" };
  const ip = await clientIp();
  const prefix = value.slice(0, 4);
  // Only failed guesses count: a venue's judges share one public IP and all sign in at the same time.
  const keys = [`judge:ip:${ip}`, `judge:prefix:${kind}:${prefix}`];
  const rows = await db.rateLimit.findMany({ where: { key: { in: keys }, resetAt: { gt: new Date() }, count: { gte: MAX_ATTEMPTS } } });
  if (rows.length > 0) return { ok: false, error: "rate" };
  const miss = async (): Promise<SignInResult> => {
    for (const k of keys) await hitRateLimit(k, MAX_ATTEMPTS, WINDOW_MS);
    return { ok: false, error: "invalid" };
  };

  if (kind === "code" && value.length !== 8) return miss();
  const code = await db.accessCode.findUnique({
    where: kind === "code" ? { codeHash: hashCode(value) } : { linkTokenHash: hashLinkToken(value) },
    include: { judge: true },
  });
  if (!code) return miss();
  const now = new Date();
  if (code.revokedAt) return { ok: false, error: "revoked" };
  if (code.validUntil <= now) return { ok: false, error: "expired" };
  if (code.validFrom > now) return { ok: false, error: "notYet" };

  await db.$transaction(async (tx) => {
    await tx.accessCode.update({ where: { id: code.id }, data: { lastUsedAt: now } });
    await writeAudit(tx, {
      actor: { type: "judge", id: code.judgeId, name: code.judge.name },
      action: "judge.signin",
      entityType: "AccessCode",
      entityId: code.id,
      editionId: code.judge.editionId,
      after: { via: kind },
    });
  });
  await startJudgeSession(code);
  return { ok: true };
}
