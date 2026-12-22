# Competition Manager: step-by-step guide (2026-12-22)

**You are here: Phase 7. The live site runs on Rust (2026-12-22). Next: test the judge app on a real phone, then merge to `main`.** Phases are numbered 0 to 7.

## Already done
- [x] Phase 0: upgrade to newer Next.js and React (a few leftovers, see "Before switching over")
- [x] Phase 1: map and spec of the API (143 operations)
- [x] Phase 2: Rust project set up
- [x] Phase 3: login and permissions
- [x] Phase 4: business rules moved to Rust
- [x] Phase 5, group 1: Setup (34 of the 143 operations)
- [x] Phase 5, group 2: people, registration, import (32 operations; 66 of 143 done, 2026-12-22)
- [x] Phase 5, group 3: rounds, planning, seating (10 operations; 76 of 143 done, 2026-12-22)
- [x] Phase 5, group 4: marks, judges, judge app (26 operations; 102 of 143 done, 2026-12-22)
- [x] Phase 5, group 5: results, winner approval, certificates, PDF; Tamil text checked (2026-12-22)
- [x] Phase 5, group 6: dashboard, print, public board, exports; all 143 operations done (2026-12-22)

## Where the code is
- One GitHub repo: `thaya2000/competition-manager`. No separate Rust repo.
- Rust API: folder `api/`, branch `rust-migration` (worktree `~/competition-manager-rust`).
- `upgrade-latest` and `rust-migration` are pushed.
- `~/competition-manager-rs` is a backup only. Do not edit it.

## Your steps (only you can do these)
1. [ ] Sign in to https://competition.161-153-51-208.sslip.io and click through a few screens. Logins are in `.env`.
2. [x] Push `rust-migration` to GitHub (2026-12-22).

## Claude's steps, in order
6. [x] Finish group 2 (people, registration, import): tested against `competition_test` and committed (2026-12-22)
   - [x] Then move Rust into this repo: branch `rust-migration` from `upgrade-latest`, folder `api/`, using `git subtree add` to keep its history.
   - [x] Check no `.env` files or `target/` are committed. Do not switch the branch of the folder serving the live site without asking.
   - [x] From then on, edit Rust only in `api/`. Keep `~/competition-manager-rs` as a backup until the push works.
7. [x] Group 3: rooms, rounds, planning, seating (check what group 1 already covers for rooms)
8. [x] Group 4: marks, judges, judge phone app
9. [x] Group 5: results, winner approval, certificates and PDF (check Tamil text early)
10. [x] Group 6: dashboard, print, public pages
11. [x] New timetable feature, backend: room blocked times, warnings, waiting score, draft generator (2026-12-22). Its drag-and-drop screen is part of Phase 6.
12. [ ] Phase 6: connect the React screens to the Rust API
    - [x] Foundation: login, sessions, app frame, dashboard (2026-12-22)
    - [x] Setup screens: edition, categories, marking schemes, rooms, certificate templates (2026-12-22)
    - [x] Registration screens: register, slip, entries, people, merge, import (2026-12-22)
    - [x] Rounds, planning, seating, print (2026-12-22)
    - [x] Judge app, marks, results, certificates (2026-12-22)
    - [x] Admin, public pages, live board (2026-12-22)
    - [x] Timetable screen (drag and drop) (2026-12-22)
    - [x] Turn into a static site (no Next server) (2026-12-22)

How it works for now: Next runs on the same database, forwards moved endpoints to Rust (`next.config.ts`),
and asks Rust who is signed in. Run both; set `RUST_API_URL` if Rust is not on 127.0.0.1:3020.

Uploaded logos and backgrounds are saved by Rust in `api/public/uploads`. For local work, link it once from the
project root so Next can show them: `ln -s ../api/public/uploads public/uploads`.
13. [ ] Phase 7: switch over
    - [x] Rehearsal on a copy: old and new results match (2026-12-22); steps in docs/SWITCH_OVER.md
    - [x] Back up the database
    - [x] Apply the new migration `prisma/migrations/20261222000000_room_blocks` (test database only so far)
    - [x] Serve `/uploads` from `api/public/uploads` (copy old uploads there first)
    - [x] Run `pnpm build` (static site in `out/`), point the website at Rust and stop the old Next server
    - [ ] Vercel deploy no longer applies (the API is a Rust server): remove `vercel.json` and `vercel-build` if unused
    - [ ] Test the judge app on a real phone

## Before switching over (leftovers)
- [ ] Decide who manages database changes after the switch
- [ ] Confirm the guesses in `openapi/README.md`
- [ ] Later, on purpose: the major version upgrades (ESLint, TypeScript and others)
- [ ] Merge `upgrade-latest` (then `rust-migration`) into `main`

## To start a work session
Paste this into Claude Code:

> Read docs/STEP_BY_STEP.md and docs/NEXT_SESSION.md in ~/competition-manager-rust, and continue from the first unticked Claude step.

Details: `NEXT_SESSION.md`, `HANDOFF.md`, `RUST_MIGRATION_PLAN.md`.
