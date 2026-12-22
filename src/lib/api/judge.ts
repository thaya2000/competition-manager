import { apiPost, type Failure } from "./client";
import type { SaveChange } from "@/components/judge/types";

export type JudgeSession = { ok: true; judge: { id: string; name: string; editionId: string; expiresAt: string } };
export type SignInError = "invalid" | "rate" | "expired" | "revoked" | "notYet";

type Fail = { ok: false; error: "session" | "forbidden" | "locked" | "invalid" | "incomplete"; missing?: number };

/** A judge whose code ran out or was revoked gets "unauthorized"; the screens call that a finished session. */
const asFail = (f: Failure & { missing?: number }): Fail => ({ ...f, error: (f.error === "unauthorized" ? "session" : f.error) as Fail["error"] });

export async function signInWithCode(code: string): Promise<{ ok: true } | { ok: false; error: SignInError }> {
  const res = await apiPost("/api/judge/sign-in-with-code", { code }, { quiet: true });
  return res.ok ? { ok: true } : { ok: false, error: res.error as SignInError };
}

export const signOutJudge = () => apiPost("/api/judge/sign-out-judge", {}, { quiet: true });

/** Quiet: the marking screen already shows what it saved, and reloading on each keystroke would be wasteful. */
export async function saveJudgeDraft(input: { roundId: string; changes: SaveChange[] }): Promise<{ ok: true; savedAt: string } | Fail> {
  const res = await apiPost<{ ok: true; savedAt: string }>("/api/judge/save-judge-draft", input, { quiet: true });
  return res.ok ? res : asFail(res);
}

export async function submitJudgeSheet(input: { roundId: string }): Promise<{ ok: true } | Fail> {
  const res = await apiPost<{ ok: true }>("/api/judge/submit-judge-sheet", input);
  return res.ok ? res : asFail(res);
}
