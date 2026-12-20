# competition-manager-rs

Rust API for Competition Manager (migration Option C; see `~/competition-manager-upgrade/docs/RUST_MIGRATION_PLAN.md`).
Axum + SQLx on the **same Postgres** database as the Next.js app. Prisma still owns the schema; do not run migrations from here yet.
The API contract is `~/competition-manager-upgrade/docs/openapi.yaml` (paths already start with `/api`).

## Run
```bash
export PATH=$HOME/.cargo/bin:$PATH
cp .env.example .env   # fill DATABASE_URL (same database as the Next app; `?schema=public` is stripped automatically)
cargo run -j2          # listens on 127.0.0.1:3020 (loopback only; nginx is the public entry)
```
Low-RAM VM: always pass `-j2` to cargo. Stop by PID (`.pid` file), never `pkill -f`.

## Endpoints so far
- `GET /api/health` — liveness + database ping.
- `GET /api/setup/list-editions` — first real read endpoint (no auth yet; loopback only; auth is Phase 3).

## Layout
`src/main.rs` startup; `config.rs` env; `error.rs` error JSON (`{ok:false,error}`); `routes/` one file per area, mounted in `routes/mod.rs`.
Measured 2026-12-20: ~10 MB RAM running (debug build), vs ~950 MB for the Next.js dev server.

## Auth (Phase 3, done 2026-12-20)
Staff: `GET /api/auth/csrf`, `POST /api/auth/login` (needs `X-CSRF-Token`), `POST /api/auth/logout`, `GET /api/auth/session`; cookie `cm_session` (JWT, 12 h) + `cm_csrf`. Judges: `POST /api/judge/sign-in-with-code`, `GET /api/judge/link?token=`, `POST /api/judge/sign-out`, `GET /api/judge/session`; cookie `cm_judge`. Protect a route by adding an `AuthUser` argument and `user.require(Action::X)?`; add the CSRF middleware (`csrf::require`) to write route groups. `cargo test -j2`: 15 pass.

## Next (Phase 4)
Port `src/domain` (pure business logic and its tests) to Rust.
