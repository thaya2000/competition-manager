# competition-manager-rs

Rust API for Competition Manager (migration Option C; see `../docs/RUST_MIGRATION_PLAN.md`).
Axum + SQLx on the **same Postgres** database as the Next.js app. Prisma still owns the schema; do not run migrations from here yet.
The API contract is `../docs/openapi.yaml` (paths already start with `/api`).

## Run
From this `api/` folder:
```bash
export PATH=$HOME/.cargo/bin:$PATH
cp .env.example .env   # fill DATABASE_URL (same database as the Next app; `?schema=public` is stripped automatically)
cargo run -j2          # listens on 127.0.0.1:3020 (loopback only; nginx is the public entry)
```
Low-RAM VM: always pass `-j2` to cargo. Stop by PID (`.pid` file), never `pkill -f`.

## The website
`pnpm build` (repo root) writes a static site to `out/`; this server serves it, plus uploads from `api/public/uploads`
(`WEB_DIR` changes the folder, default `../out`). One process, one port. `pnpm start` builds and runs the server.
For front-end work, `pnpm dev` still works: Next passes `/api` and `/uploads` on to this server (`RUST_API_URL`).
`TZ_EVENT` must be the same for `pnpm build` and for the server.

## Endpoints so far
- `GET /api/health` — liveness + database ping.
- `GET /api/setup/list-editions` — first real read endpoint (no auth yet; loopback only; auth is Phase 3).

## Layout
`src/main.rs` startup; `config.rs` env; `error.rs` error JSON (`{ok:false,error}`); `routes/` one file per area, mounted in `routes/mod.rs`.
Measured 2026-12-20: ~10 MB RAM running (debug build), vs ~950 MB for the Next.js dev server.

## Auth (Phase 3, done 2026-12-20)
Staff: `GET /api/auth/csrf`, `POST /api/auth/login` (needs `X-CSRF-Token`), `POST /api/auth/logout`, `GET /api/auth/session`; cookie `cm_session` (JWT, 12 h) + `cm_csrf`. Judges: `POST /api/judge/sign-in-with-code`, `GET /api/judge/link?token=`, `POST /api/judge/sign-out`, `GET /api/judge/session`; cookie `cm_judge`. Protect a route by adding an `AuthUser` argument and `user.require(Action::X)?`; add the CSRF middleware (`csrf::require`) to write route groups. `cargo test -j2`: 15 pass.

## Domain logic (Phase 4, done 2026-12-20)
`src/domain/*` is a port of the Next.js `src/domain` (scoring, ranking, advancement, mark cells, schemes, grade, edition status, heats, round labels, seating, index numbers, entry rules, certificates, duplicates, people rank, spreadsheet import). 136 domain tests (TS has 127); all TS tests ported with the same inputs; heat shuffle verified bit-for-bit against Node. Known differences: no NFKC normalisation, approximate Intl.Collator ordering for seat sort, hand-written Unicode mark ranges, scheme validation messages approximate zod.

## Endpoints (Phase 5)
Group 1 Setup done 2026-12-20 (34 operations): editions, settings, setup queries (`routes/edition_settings.rs`, `editions.rs`), age categories, competitions, marking schemes (`catalog.rs`), rooms, users, audit (`rooms_users.rs`). Tested on a COPY of the database: `competition_test` (env in `.env.test`, not committed; recreate with `pg_dump competition | psql competition_test`). Run a test server: `set -a; . ./.env.test; set +a; PORT=3050 cargo run -j2`. Pattern for new endpoints: `AuthUser` + `user.require(Action::X)?`, validate -> `ApiError::Invalid`, one transaction, `audit::write` inside it, `routes()` wrapped by `csrf_guarded`.

Group 2 People, registration, import done 2026-12-22 (32 operations): `registration.rs`, `registration_entries.rs`, `people.rs`, `import_routes.rs`, `import_files.rs`. Every endpoint tested against `competition_test`.

Group 3 Rounds, planning, advancement, seating done 2026-12-22 (10 operations; rooms were in group 1): `planning.rs`, `seating.rs`. Tested against `competition_test`. Round names are compiled in from `../messages/*/common.json`.

Group 4 Marks, judges, access codes, judge app done 2026-12-22 (26 operations): `marks.rs`, `judges.rs`, `judge_app.rs`, shared `marking.rs`. Tested against `competition_test`. Judge app writes need no CSRF header (SameSite cookie, JSON only).

## Next
All 143 operations are ported (see docs/openapi.yaml): all groups are ported; next is the timetable feature, then Phase 6 (static frontend). Certificate PDFs need headless Chromium (`CHROMIUM_EXECUTABLE_PATH` in `.env`), one job at a time. Each endpoint: AuthUser + permission, CSRF on writes, transaction, audit row.
