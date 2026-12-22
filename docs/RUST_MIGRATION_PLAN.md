# Rust migration plan (Option C: Rust API + React frontend)

Goal: lower RAM and disk. Keep the React screens, design and Tamil text. Replace the server side with Rust.
Rule: the old app keeps running untouched until cutover. Commit after each finished group (brief messages, no co-author lines).
Tick boxes as you go and note the date.

Target shape:
```
browser -> nginx -> static frontend files (built from React/Next export)
                 -> /api/*  -> Rust (Axum + SQLx) -> same Postgres
```
Expected runtime RAM: Rust process well under 100 MB (PDF jobs excluded). Build tools (node_modules ~1.2 GB) are needed only when building.

## Phase 0 — Upgrade to latest (do first, on a branch/copy)
- [x] branch `upgrade-latest`, worktree `~/competition-manager-upgrade` (2026-12-20)
- [ ] Check latest Next.js, React, Prisma, next-auth, other deps (`pnpm outdated`); read Next breaking changes in `node_modules/next/dist/docs/` (AGENTS.md says this Next differs from older ones).
- [x] Upgraded within safe ranges: Next 16.4.3 -> 16.5.3, React 19.3.0 -> 19.3.1, plus minor/patch bumps (Radix, TanStack, next-intl, recharts, lucide, etc.). `pnpm typecheck` clean, `pnpm lint` 0 errors, `pnpm test` 263 passed, `pnpm build` OK.
- [ ] Not upgraded (major versions, do deliberately later): eslint 9 -> 10, typescript 5 -> 7, @types/node 20 -> 26, prisma 7 -> 8 (release candidate only), puppeteer-core 25 -> 26, @sparticuz/chromium 153 -> 158 (test PDFs first).
- [ ] Manual login + page check on the upgraded build.
- [ ] Restart dev server on :3010, confirm https://competition.161-153-51-208.sslip.io works.
- [ ] Commit. Note versions here: ________

## Phase 1 — Map the API (read-only)
- [x] For each of the 21 files in `src/server/actions/` list every exported action: permission, audit event, tables written (generated into `docs/API_MAP.md`, 80 actions; zod input shapes still to add).
- [ ] List the 14 `route.ts` handlers and the data each of the 42 pages loads.
- [x] `docs/API_MAP.md` (80 actions, 14 routes, 42 pages), `docs/API_QUERIES.md` (64 read functions), `docs/API_SCHEMAS.md` (zod request schemas). Phase 1 documentation done 2026-12-20.
- [x] Phase 1b: `docs/API_CONVENTIONS.md` + merged `docs/openapi.yaml` (143 operations, valid, lint 0 errors) done 2026-12-20. Guesses to confirm are listed in `docs/openapi/README.md`.
- [ ] Review the spec's guesses with the owner/code (auth paths, pagination, error statuses) before Phase 2.
- [ ] Generate the typed frontend client from the spec (e.g. `openapi-typescript`) when Phase 6 starts.
- [ ] Group endpoints: Setup, Registration/People/Import, Planning/Heats/Seating/Rooms, Marking/Judges/Judge app, Results/Advancement/Awards, Certificates/PDF, Users/Settings.

## Phase 2 — Rust skeleton
- [x] `~/competition-manager-rs` created (Axum 0.8, SQLx 0.9, tokio, serde, tracing, tower-http), builds with `cargo build -j2`.
- [x] Config from env (same `.env` names: DATABASE_URL, AUTH_SECRET, JUDGE_SESSION_SECRET, CODE_PEPPER, TZ_EVENT, APP_URL).
- [ ] Connect to the existing `competition` DB (read the schema; do NOT change migrations while Prisma still owns them). Decide who owns migrations after cutover (SQLx migrate, baseline from Prisma SQL).
- [x] `/api/health` and `/api/setup/list-editions` on 127.0.0.1:3020 (not public). Reads the existing DB; ~10 MB RAM.
- [ ] Add build/run notes to HANDOFF.md.

- Phase 2 done 2026-12-20. Remaining Phase 2 item: decide who owns migrations after cutover.

## Phase 3 — Auth
- [x] Verify Rust can check existing bcrypt hashes (so no password resets). Use argon2 for new hashes only if desired.
- [x] Cookie sessions for staff; separate signed cookie for judges (one-day code / QR link, `CODE_PEPPER`). Rate limiting (table `RateLimit` exists).
- [x] Roles: ADMIN, ORGANIZER, DATA_ENTRY + a `can()` permission check ported from `src/lib`.
- [x] Audit log writes (`AuditLog` table) on every change.
- Phase 3 done 2026-12-20: tested against real data (login with existing bcrypt hashes works; judge codes hash-compatible with the old app; rate limits; revoke takes effect at once). Permission matrix now lets organizers approve winners (also changed in the Next.js app). Staff session is re-checked against the User row on every request.
- Not covered yet: audit-reading endpoints, CSRF middleware on write groups other than auth, password change/reset.

## Phase 4 — Port domain logic first
- [x] Port the 23 files in `src/domain/` to a Rust crate/module. Port the unit tests too; results must match the TS tests exactly.
- [x] Do not call Prisma/Next from domain code (same rule as CLAUDE.md).
- Phase 4 done 2026-12-20: 16 domain files ported, 136 Rust tests (TS: 127), all TS tests ported 1:1. Differences to remember: no NFKC normalisation in name matching; seat sort approximates `Intl.Collator`; Unicode combining marks via a range table (Tamil exact); zod messages in scheme validation approximate. Compare real data outputs (ranking, heats) between the apps in Phase 7.

## Phase 5 — Endpoint groups (one group at a time; commit each)
- [x] Setup (editions, categories, competitions, schemes/criteria) (2026-12-20)
- [x] People, entries, registration, CSV/Excel import (2026-12-22)
- [x] Rooms, rounds, planning (heats, advancement), seating (2026-12-22)
- [x] Marking, judges, access codes, judge phone app endpoints (2026-12-22)
- [ ] Results, awards, winner approval
- [ ] Certificates + PDF (keep Chromium first; native PDF later only if RAM demands)
- [ ] Users, settings, shell/dashboard data, public/verify/board pages

## Phase 6 — Switch the frontend
- [ ] Make Next.js a static frontend (`output: "export"` or a plain SPA build): replace each Server Action and server-side page query with an API call, group by group, behind a feature flag or per-route.
- [ ] Remove next-auth and Prisma from the frontend at the end.
- [ ] Keep next-intl messages (`messages/en`, `messages/ta`) unchanged.

## Phase 7 — Cutover
- [ ] Run old and new on the same data copy; compare results for the 2026 demo edition (heats, marks, results, certificates).
- [ ] Back up the database (`docs/BACKUPS.md`).
- [ ] nginx: serve static files + proxy `/api` to Rust; stop the Next server; run Rust under systemd.
- [ ] Re-measure RAM/disk and update HANDOFF.md section 3.

## Requirements to carry into every phase
- Business rules and default numbers confirmed by the owner are in `docs/OWNER_RULES.md`. Verify each against the current app/spec, and keep them configurable (per competition/year) in the Rust API.
- Future phase after the migration: public self-registration for parents/participants.

## Risks
- Auth (next-auth + judge cookies) is the riskiest piece.
- Tamil PDF rendering: test early; keep Chromium for PDFs until a native option is proven.
- Server Actions revalidation behavior must be replaced with explicit refetching in the frontend.
- Judge phone app must keep working during the switch (test on a real phone).

## Progress log
- 2026-12-22: Rust code moved into this repo as `api/` (branch `rust-migration`, history kept with git subtree). One repo only.
- 2026-12-20: app cloned, seeded, hosted publicly; plan written; nothing migrated yet.
