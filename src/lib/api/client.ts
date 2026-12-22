/** Browser calls to the Rust API. Same origin: Next rewrites them in development, nginx in production. */
export type Failure = { ok: false; error: string };

async function csrfToken() {
  const saved = document.cookie.match(/(?:^|; )cm_csrf=([^;]+)/)?.[1];
  if (saved) return saved;
  const res = await fetch("/api/auth/csrf", { cache: "no-store" });
  return ((await res.json()) as { csrfToken: string }).csrfToken;
}

/** POSTs JSON. Resolves with the body for both outcomes (`ok` tells them apart); rejects when the server is unreachable. */
export async function apiPost<T = { ok: true }>(path: string, body?: unknown): Promise<T | Failure> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": await csrfToken() },
    body: JSON.stringify(body ?? {}),
  });
  return (await res.json()) as T | Failure;
}
