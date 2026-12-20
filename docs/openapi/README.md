# docs/openapi

`../openapi.yaml` is the **merged, valid OpenAPI 3.1 spec** (143 operations, ~200 schemas; passes `redocly lint` with 0 errors, 61 style warnings). It is now the source of truth for the Rust API and the generated frontend client; edit it directly.
The `part-*.yaml` files are the per-area drafts the spec was merged from (written 2026-12-20 by reading the code). Keep them only as history; do not edit them.

Known guesses to confirm against the real behaviour (see agent notes): login request field names and Auth.js paths (`/auth/csrf`, `/auth/login`, `/auth/logout`, `/auth/session`), cookie names (`session`, `judge_session`), pagination (source uses fixed page size 25 with `rows/pageCount`; spec follows `docs/API_CONVENTIONS.md`, decide which to keep),
HTTP status mapping for action errors, "(inferred)" permissions on read endpoints, array results wrapped as `{items}`, and the mark-range error keys from `validateMark`.
Lint: `pnpm --package=@redocly/cli dlx redocly lint docs/openapi.yaml`.
