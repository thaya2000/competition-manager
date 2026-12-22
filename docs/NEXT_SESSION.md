# Next session: how to resume (written 2026-12-20, end of session 1; usage limit reached)

## 1. Start a new Claude Code session
Open Claude Code in `~/competition-manager-rust` (git worktree, branch `rust-migration`) and paste:

> Read docs/STEP_BY_STEP.md, docs/NEXT_SESSION.md, docs/HANDOFF.md, docs/RUST_MIGRATION_PLAN.md and api/README.md. Check git status, then continue Phase 5. Test only against `competition_test`, commit small.

Owner style: short, step by step, plain words (ADHD). Sub-agents welcome (2-3 at a time).

## 2. Where we stopped
- Phases 0-4 done. Phase 5 groups 1 (Setup) and 2 (people, registration, import) are done and committed in the Rust repo (2026-12-22).
- Next: group 3, rooms/rounds/planning/seating (check what group 1 already covers for rooms).
- Then: Marks/Judges, Results/Certificates (+PDF), Shell/print/public pages; the new timetable feature, Phase 6 (static frontend), Phase 7 (cutover).
- Rust code lives in `api/` on branch `rust-migration`. Edit it only there. `~/competition-manager-rs` is a backup.
- `api/.env` and `api/.env.test` are local copies (git-ignored).
- The live site still runs from `~/competition-manager-upgrade` (branch `upgrade-latest`). Ask the owner before switching that folder's branch.

## 3. Services, ports, memory
| What | Where |
|---|---|
| Live Next.js dev server | port 3010; nginx site `competition` |
| Rust API (dev) | 127.0.0.1:3020, not public (`cd ~/competition-manager-rust/api && ./target/debug/competition-manager-rs &`) |
| Test database | `competition_test`, env `~/competition-manager-rust/api/.env.test` (not committed) |
| ERP apps | ports 3000, 3007: do not touch |
RAM is tight: always `cargo ... -j2`, one build at a time.

## 4. GitHub
- One repo: `thaya2000/competition-manager`. The deploy key is already set up, so plain `git push` works.
- `upgrade-latest` is pushed. `main` on GitHub is unchanged. `rust-migration` is not pushed yet (first time: `git push -u origin rust-migration`).
- Ask the owner before each push. Never push `.env`, `.env.test`, `.pid`. Commits: brief messages, no co-author trailers.

## 5. Open decisions / guesses
- `docs/openapi/README.md` lists guessed items (auth paths, cookie names, pagination, error statuses).
- Audit endpoints allow organizers; schemes list needs setup.manage; new password hashes use bcrypt cost 10.
- Uploaded logos go to `public/uploads/logos`; the Rust server has no static route yet.
- Owner rules in `docs/OWNER_RULES.md`: configurable index format, confirm contact details yearly, global age groups (app copies per edition today), timetable generator is a new feature.
