import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { db } from "@/lib/db";

export const JUDGE_COOKIE = "cm_judge";
/** Server Actions post to the page URL, so a /judge cookie path covers them. */
const COOKIE_PATH = "/judge";

export type JudgeSession = {
  judgeId: string;
  judgeName: string;
  editionId: string;
  accessCodeId: string;
  expiresAt: Date;
};

function secret() {
  const s = process.env.JUDGE_SESSION_SECRET;
  if (!s) throw new Error("JUDGE_SESSION_SECRET is not set");
  return new TextEncoder().encode(s);
}

/** Sign the session JWT and set the cookie; both expire at the code's validUntil. */
export async function startJudgeSession(code: { id: string; judgeId: string; validUntil: Date }) {
  const token = await new SignJWT({ jid: code.judgeId, cid: code.id })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(Math.floor(code.validUntil.getTime() / 1000))
    .sign(secret());
  (await cookies()).set(JUDGE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: COOKIE_PATH,
    expires: code.validUntil,
  });
}

export async function endJudgeSession() {
  (await cookies()).set(JUDGE_COOKIE, "", { httpOnly: true, sameSite: "lax", path: COOKIE_PATH, maxAge: 0 });
}

/**
 * Verifies the cookie AND re-checks the access code in the database on every call,
 * so revoking or expiring a code takes effect immediately.
 */
export async function getJudgeSession(): Promise<JudgeSession | null> {
  const token = (await cookies()).get(JUDGE_COOKIE)?.value;
  if (!token) return null;
  let jid: string, cid: string;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    jid = String(payload.jid);
    cid = String(payload.cid);
  } catch {
    return null;
  }
  const code = await db.accessCode.findUnique({ where: { id: cid }, include: { judge: true } });
  const now = new Date();
  if (!code || code.judgeId !== jid || code.revokedAt || code.validFrom > now || code.validUntil <= now) return null;
  return { judgeId: code.judgeId, judgeName: code.judge.name, editionId: code.judge.editionId, accessCodeId: code.id, expiresAt: code.validUntil };
}
