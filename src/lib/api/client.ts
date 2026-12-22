/** Browser calls to the Rust API. Same origin: Next rewrites them in development, nginx in production. */
export type Failure = { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Fired after every successful write, so screens reload what they show (see Providers). */
export const CHANGED_EVENT = "cm:changed";

export async function csrfToken() {
  const saved = document.cookie.match(/(?:^|; )cm_csrf=([^;]+)/)?.[1];
  if (saved) return saved;
  const res = await fetch("/api/auth/csrf", { cache: "no-store" });
  return ((await res.json()) as { csrfToken: string }).csrfToken;
}

/** GET as JSON. `null` when not found; goes to the sign-in page when the session has ended. */
export async function apiGet<T>(path: string): Promise<T | null> {
  const res = await fetch(path, { cache: "no-store" });
  if (res.status === 404) return null;
  if (res.status === 401) window.location.assign(path.startsWith("/api/judge/") ? "/judge" : "/login");
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return res.json();
}

/** POSTs JSON or a form. Resolves with the body for both outcomes (`ok` tells them apart); rejects when the server is unreachable. */
export async function apiPost<T = { ok: true }>(path: string, body?: unknown, { quiet = false } = {}): Promise<T | Failure> {
  const form = body instanceof FormData;
  const res = await fetch(path, {
    method: "POST",
    headers: { "X-CSRF-Token": await csrfToken(), ...(form ? {} : { "Content-Type": "application/json" }) },
    body: form ? body : JSON.stringify(body ?? {}),
  });
  const out = (await res.json()) as T | Failure;
  if (res.ok && !quiet) window.dispatchEvent(new Event(CHANGED_EVENT));
  return out;
}
