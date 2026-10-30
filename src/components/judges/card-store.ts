/**
 * One-time hand-off of a freshly generated access code to the print page.
 * The plain code is never stored server-side, so the card can only be built from this payload.
 * sessionStorage is per tab and the entry expires quickly.
 */
export type CardPayload = { code: string; linkUrl: string; validFrom: string; validUntil: string; storedAt: number };

const key = (judgeId: string) => `cm:judgeCard:${judgeId}`;
const MAX_AGE_MS = 30 * 60_000;

export function storeCard(judgeId: string, p: Omit<CardPayload, "storedAt">) {
  try {
    sessionStorage.setItem(key(judgeId), JSON.stringify({ ...p, storedAt: Date.now() }));
  } catch {
    /* storage blocked: the card page will explain the code is gone */
  }
}

/** Raw stored string (stable between calls, so usable as a useSyncExternalStore snapshot). */
export function rawCard(judgeId: string): string | null {
  try { return sessionStorage.getItem(key(judgeId)); } catch { return null; }
}

export function parseCard(raw: string | null): CardPayload | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as CardPayload;
    return Date.now() - p.storedAt > MAX_AGE_MS ? null : p;
  } catch {
    return null;
  }
}

export function clearCard(judgeId: string) {
  try { sessionStorage.removeItem(key(judgeId)); } catch { /* ignore */ }
}
