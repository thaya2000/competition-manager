# API conventions (Phase 1b) — apply to every endpoint in `docs/openapi/`

- Base path `/api`, JSON only, UTF-8, OpenAPI 3.1. Field names `camelCase`, identical to the Prisma/TypeScript names.
- **Endpoints:** every server action = `POST /api/<area>/<actionName in kebab-case>`; every read function = `GET /api/<area>/<name in kebab-case>` with query parameters. Resource ids in the path only where the action already takes one id (e.g. `POST /api/rooms/{id}/update`).
- **Auth:** staff session cookie (`HttpOnly`, `Secure`, `SameSite=Lax`) with a CSRF token header `X-CSRF-Token` on every POST. Judge endpoints use a separate signed judge cookie. Security schemes: `staffSession`, `judgeSession`. Each operation lists the required permission from `src/lib/auth/permissions.ts` in an `x-permission` extension.
- **Dates:** date-only fields `YYYY-MM-DD`; timestamps ISO 8601 UTC with `Z`. **Decimals** (marks, scores): JSON numbers with at most 4 decimals (compare at 4 dp as in `src/domain/scoring.ts`).
- **Success:** `200` `{ "ok": true, ...data }`; create returns `{ "ok": true, "id": "..." }`.
- **Validation error:** `422` `{ "ok": false, "error": "invalid", "fieldErrors": { "<field>": "<messageKey>" } }` — message keys are the existing i18n keys (e.g. `dateOrder`), never English text.
- **Other errors:** `401` not signed in, `403` `{ "ok": false, "error": "forbidden" }`, `404` `{ "ok": false, "error": "notFound" }`, `409` conflict (e.g. entry already exists) with an `error` key, `429` rate limited. Error keys are the same strings the TypeScript `ActionResult` uses today.
- **Lists:** `?page` and `?pageSize` (default 50, max 200) where the TypeScript query paginates; response `{ "items": [...], "total": n }`.
- **Locale:** `Accept-Language` or `?locale=en|ta` only for print/PDF endpoints; all other text is stored data, UI strings stay in the frontend.
- **Audit:** every write endpoint writes the audit event listed in `docs/API_MAP.md`; the API response never exposes password hashes or access-code hashes.
- **Binary:** PDFs, Excel and CSV exports are `GET` returning the file with the right content type.
- Every operation gets an `operationId` equal to the original TypeScript function name, a `tags` entry for its area, and `x-source` pointing at the source file.
