# Next session: how to resume (written 2026-12-20, end of session 1; usage limit reached)

## 1. Start a new Claude Code session
Open Claude Code in `~/competition-manager-upgrade` (git worktree, branch `upgrade-latest`) and paste:

> Read docs/NEXT_SESSION.md, docs/HANDOFF.md and docs/RUST_MIGRATION_PLAN.md in ~/competition-manager-upgrade, and ~/competition-manager-rs/README.md. Check both repos (git status/log), finish the half-done work in "Where we stopped", then continue Phase 5. Use 2-3 sub-agents in parallel, test only against `competition_test`, commit small.

Owner style: short, step by step, plain words (ADHD). Sub-agents welcome (2-3 at a time).

## 2. Where we stopped
- Phases 0-4 done (upgrade, OpenAPI spec, auth, domain port). Phase 5 group 1 (Setup, 34 operations) done and committed in the Rust repo.
- **Phase 5 group 2 (registration/entries, people/merge, spreadsheet import) was IN PROGRESS with 3 sub-agents** when the usage limit hit. They edit `~/competition-manager-rs/src/routes/registration.rs`, `people.rs`, `import_routes.rs`, `import_files.rs` and Cargo.toml/lock. Their work may be partly written and is **uncommitted**. First: `cd ~/competition-manager-rs && git status && export PATH=$HOME/.cargo/bin:$PATH && cargo test -j2`. If it compiles, test every endpoint against `competition_test` (see that README), delete test rows, commit. If a file is half-done, redo that part only. Check for leftover test servers on ports 3040-3042 (`ss -ltnp`; stop by PID, never `pkill -f`).
- Remaining after group 2: Rounds/Planning/Seating, Marks/Judges, Results/Certificates (+PDF), Shell/print/public pages; then the new timetable feature, Phase 6 (static frontend), Phase 7 (cutover).
- This folder: `docs/NEXT_SESSION.md` is not committed yet if `git status` shows it; commit it first.
- Live site https://competition.161-153-51-208.sslip.io runs the Next dev server from this folder on port 3010. Nobody has clicked through the upgraded site: sign in and check a few screens (logins are in `.env`, never in docs).

## 3. Services, ports, memory
| What | Where |
|---|---|
| Live Next.js dev server | port 3010; nginx site `competition` |
| Rust API (dev) | 127.0.0.1:3020, not public (`cd ~/competition-manager-rs && ./target/debug/competition-manager-rs &`) |
| Test database | `competition_test`, env `~/competition-manager-rs/.env.test` (not committed) |
| ERP apps | ports 3000, 3007: do not touch |
RAM is tight: always `cargo ... -j2`, one build at a time.

## 4. Pushing to GitHub (NOT done yet)
Nothing has been pushed. Two deploy keypairs were generated (private keys stay in `~/.ssh`, never share them):
- `~/.ssh/competition_manager_deploy(.pub)` for the Next.js repo `thaya2000/competition-manager`
- `~/.ssh/competition_manager_rs_deploy(.pub)` for a new Rust repo `thaya2000/competition-manager-rs`
Owner steps (GitHub web): repo Settings > Deploy keys > Add deploy key, paste the output of `cat ~/.ssh/competition_manager_deploy.pub`, tick **Allow write access**. Create an empty private repo `competition-manager-rs` and add the `_rs_deploy.pub` key the same way.
Then (first session task) add to `~/.ssh/config`:
```
Host github-competition
  HostName github.com
  User git
  IdentityFile ~/.ssh/competition_manager_deploy
  IdentitiesOnly yes
Host github-competition-rs
  HostName github.com
  User git
  IdentityFile ~/.ssh/competition_manager_rs_deploy
  IdentitiesOnly yes
```
and run `cd ~/competition-manager-upgrade && git remote set-url origin git@github-competition:thaya2000/competition-manager.git && git push -u origin upgrade-latest`; for Rust: `cd ~/competition-manager-rs && git remote add origin git@github-competition-rs:thaya2000/competition-manager-rs.git && git push -u origin HEAD`. Ask the owner before each push. Never push `.env`, `.env.test`, `.dev.pid`, `.pid`. Commits: brief messages, no co-author trailers.

## 5. Open decisions / guesses
- `docs/openapi/README.md` lists guessed items (auth paths, cookie names, pagination, error statuses).
- Audit endpoints allow organizers; schemes list needs setup.manage; new password hashes use bcrypt cost 10.
- Uploaded logos go to `public/uploads/logos`; the Rust server has no static route yet.
- Owner rules in `docs/OWNER_RULES.md`: configurable index format, confirm contact details yearly, global age groups (app copies per edition today), timetable generator is a new feature.
