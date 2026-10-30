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
  const [byIp, byPrefix] = await Promise.all([
    hitRateLimit(`judge:ip:${ip}`, MAX_ATTEMPTS, WINDOW_MS),
    hitRateLimit(`judge:prefix:${kind}:${prefix}`, MAX_ATTEMPTS, WINDOW_MS),
  ]);
  if (byIp || byPrefix) return { ok: false, error: "rate" };

  if (kind === "code" && value.length !== 8) return { ok: false, error: "invalid" };
  const code = await db.accessCode.findUnique({
    where: kind === "code" ? { codeHash: hashCode(value) } : { linkTokenHash: hashLinkToken(value) },
    include: { judge: true },
  });
  if (!code) return { ok: false, error: "invalid" };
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
