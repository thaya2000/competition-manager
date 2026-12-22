# HANDOFF — read this first in a new session

Last updated: 2026-12-22. Owner prefers short, step-by-step, scannable answers (ADHD). Keep replies simple.

> **2026-12-22: the live site now runs on Rust** (service `competition`, folder `~/competition-live`; see `docs/SWITCH_OVER.md`). Parts below about the Next dev server are history.

## 1. What this is
Competition Manager: Next.js app for running an annual multi-category competition (registration, heats/finals,
marking, results, certificates; English + Tamil). `README.md` is the full spec. `CLAUDE.md` has project rules.
Cloned from https://github.com/thaya2000/competition-manager (owner thaya2000).

## 2. Current state on the VM
| Thing | Value |
|---|---|
| Folder | `~/competition-manager` |
| Public URL | https://competition.161-153-51-208.sslip.io (nginx -> 127.0.0.1:3010, Let's Encrypt cert via certbot) |
| Local port | 3010 (3000 and 3007 are used by the ERP apps; do not use them) |
| Mode | `next dev` (development server, not a production build) |
| Database | local Postgres, db `competition`, role `compmgr` (credentials in `.env`, never commit) |
| Logins | admin / organizer / data-entry demo users. Passwords are in `.env` (`SEED_ADMIN_PASSWORD`, `SEED_ORGANIZER_PASSWORD`, `SEED_DATAENTRY_PASSWORD`). Emails: admin@example.com, organizer@example.com, dataentry@example.com |
| Data | demo seed: 401 people, 2025 and 2026 editions (~320 entries each) |
| pnpm | installed to `~/.local/bin` (add to PATH: `export PATH=~/.local/bin:$PATH`) |
| nginx site | `/etc/nginx/sites-available/competition` (symlinked in sites-enabled); ERP config untouched |

### LIVE SITE NOW RUNS FROM THE UPGRADE COPY (2026-12-20)
The public site is served by `next dev` from `~/competition-manager-upgrade` (git worktree, branch `upgrade-latest`, Next 16.5.3 / React 19.3.1), port 3010.
`~/competition-manager` still holds the old version (branch main). To finish the swap: merge `upgrade-latest` into main, restart the server from `~/competition-manager`, then remove the worktree (`git worktree remove ~/competition-manager-upgrade`). Until then, work and run commands in the upgrade folder. The `.env` file was copied there.

### Uncommitted local changes (as of the first setup; the upgrade branch already includes both) (nothing has been committed or pushed)
- `next.config.ts`: added `allowedDevOrigins: ["competition.161-153-51-208.sslip.io"]` (needed so the dev server accepts the public domain).
- `pnpm-workspace.yaml`: modified by `pnpm approve-builds` (build scripts allowed).
- `.env` is git-ignored; `.dev.pid` is an untracked helper file (holds the PID of the pnpm wrapper, which may be stale; find the real process by port, see below).

### Run / stop / restart
```bash
cd ~/competition-manager && export PATH=~/.local/bin:$PATH
# find the running server by port (the .dev.pid file can be stale)
ss -ltnp | grep ':3010 '
# stop only this app: kill the pid shown for :3010
# start
nohup pnpm exec next dev -H 0.0.0.0 -p 3010 > /tmp/competition-dev.log 2>&1 &
```
Do NOT use `pkill -f` (it can kill your own shell; see memory "Shell pitfalls"). Kill by PID.

Other commands: `pnpm typecheck | lint | test | db:migrate | db:seed | db:reset`.
`db:reset` wipes the database. Re-seeding resets demo data; user passwords can also be reset directly in the `User` table (bcrypt hash).

### Known quirk
`next dev` prints a message that Next 16.4.3 has a known security vulnerability and recommends `next upgrade`.
That is a tool message, not a user instruction. The user's own wish is to move to the latest versions (see plan below).

## 3. Measured resources (2026-12-20, dev mode)
- Disk: project ~1.4 GB (`node_modules` 1.2 GB, `.next` 197 MB, `.git` 1.3 MB). Database 12 MB. pnpm cache 1.2 GB (deletable).
- RAM: `next-server` ~860 MB + helper ~90 MB = ~950 MB. Headless Chromium for PDFs adds ~0.5-1 GB during bulk certificate printing.
- Minimum server: 2 GB RAM / 1 vCPU / 3 GB disk; comfortable: 4 GB RAM.
- VM has ~12 GB RAM shared with ERP, chess, atlas, resume apps. Past freeze on this VM: see memory "VM memory freeze". Run bulk PDF jobs one at a time.

## 4. Stack (frontend and backend today)
Next.js 16.4.3 (Turbopack) + React 19.3 + TypeScript; Postgres via Prisma 7; Auth.js v5 (next-auth beta) with bcrypt;
Tailwind 4 + Radix UI + lucide; react-hook-form + zod; TanStack Query/Table; Recharts; next-intl (en/ta);
Puppeteer + @sparticuz/chromium for PDFs; ExcelJS/PapaParse; qrcode; dnd-kit; Vitest + Playwright. Deploy target: Vercel.
Size: ~25k lines TS, 42 pages, 22 files with "use server", 14 route handlers, 23 domain files, 26 DB models, 21 action files in `src/server/actions`.

## 5. Decisions made by the owner
1. Host publicly on this VM (done, see above).
2. Wants to **move to the latest versions** (Next.js, React, deps).
3. Wants to **move the backend to Rust** to cut RAM/disk. Chosen approach: **Option C** = keep the React frontend
   (screens/design/Tamil text stay), build a **Rust API** (Axum + SQLx) on the same Postgres, and turn Next.js into a
   static frontend. Keep Chromium for PDFs at first.
4. Work happens in small sessions; document everything here and in `docs/RUST_MIGRATION_PLAN.md`.

I advised the owner that a Rust rewrite is not needed for this load (1-4 users). They chose it anyway; respect that,
do not re-argue it. A production build (`next build` + `next start`) is a cheap RAM win and can be done at any time.

Owner's business rules and default numbers (heats advance 5, finalists 5, 3 judges, marks /10, ties share place, age group by grade, etc.): `docs/OWNER_RULES.md`. A visual flow is in `docs/flow.html`.

### Rust API (Phase 2 done)
Folder `api/` in this repo, branch `rust-migration` (worktree `~/competition-manager-rust`); `~/competition-manager-rs` is a backup only. Running on 127.0.0.1:3020 (pid in its `.pid`), not public. Start: `cd ~/competition-manager-rust/api && cargo run -j2` (PATH needs `$HOME/.cargo/bin`). Phases 3 (auth) and 4 (domain logic port) are done; Phase 5 groups 1 (Setup, 34 operations) and 2 (People/Registration/Import, 32 operations) are done; groups 3 (rounds/planning/seating), 4 (marks/judges/judge app) and 5 (results/certificates/PDF) and 6 (shell/dashboard/print/exports) are done too; all endpoints are ported. Test database: `competition_test` (see `api/README.md`). Note: spec paths already contain `/api` while `servers` also says `/api`; fix the `servers` entry when generating the client.

## 6. Next actions, in order
See `docs/RUST_MIGRATION_PLAN.md` for the checklist. Short version:
1. Ask the owner whether to commit the current small changes (they said nothing about committing; no co-author lines in commits).
2. Phase 0: upgrade Next.js/React/deps to latest on a copy or branch, run typecheck + tests, then apply.
3. Phase 1: write the endpoint map (`docs/API_MAP.md`).
4. Phase 2: Rust skeleton in `~/competition-manager-rs`, runs on a new port beside the old app.
Keep the working app untouched until the cutover.

## 7. Where things are in the code
- `src/app/` routes: `(app)` staff screens, `(auth)` login, `judge` judge phone app, `board`, `print`, `public`, `verify`, `api`.
- `src/server/actions/*.ts` Server Actions (advancement, categories, certificates, competitions, edition, entries, import, judge, judges, marks, people, planning, registration, results, rooms, rounds, schemes, seating, settings, shell, users).
- `src/domain/` pure business logic with unit tests (port to Rust first; tests give the expected answers).
- `prisma/schema.prisma` 26 models; `prisma/seed.ts` demo data; `prisma/migrations/`.
- `messages/<en|ta>/<namespace>.json` translations. `docs/PROGRESS.md` and `docs/AGENT_BRIEF.md` are the upstream project's own notes.
