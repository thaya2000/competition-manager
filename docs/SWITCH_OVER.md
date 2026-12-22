# Switching the live site to Rust

## Done on 2026-12-22: the live site runs on Rust
- Service `competition` (systemd, starts at boot), port 3010, run from `~/competition-live` (program, `web/`, `api/.env`, `api/public/uploads`). It is separate from the development folders.
- Backup taken just before: `~/backups/competition-switch-2026-12-22-*.dump`.
- Checked through the public HTTPS address: sign-in, 18 pages, Excel export, Tamil PDF, sign-out. Judge app on a real phone: still to do.

### Release a new version
```bash
cd ~/competition-manager-rust && git pull && pnpm install --frozen-lockfile && (set -a; . ~/competition-live/api/.env; set +a; pnpm build) && (cd api && ~/.cargo/bin/cargo build --release -j2)
```
Apply any new migration (back up first), then:

```bash
cd ~/competition-manager-rust && sudo systemctl stop competition && cp api/target/release/competition-manager-rs ~/competition-live/api/competition-manager && rm -rf ~/competition-live/web && cp -r out ~/competition-live/web && rm -rf ~/competition-live/web/uploads && sudo systemctl start competition
```

Logs: `sudo journalctl -u competition -f`

---

The rest is the plan used for the switch (paths in the service file below are now `~/competition-live`).

Rehearsed 2026-12-22 on a copy of the live data.

## What the rehearsal showed
- The new database migration applies cleanly (adds the `RoomBlock` table).
- Old and new apps on the same copy gave the same values in 34 comparisons (entry, count and results exports, full export, dashboard, live board) for the 2025 edition. Slip PDFs: 40 pages each.
- Layout-only differences: competitions inside one cell are listed in setup order; blank cells are left out; one column moved in the Rounds sheet; new RoomBlocks sheet.
- Existing passwords work. The old app still runs on the migrated database, so going back is safe.
- Not tested: behind nginx/HTTPS, and the judge app on a real phone.

## Before
`api/.env` already points at the live database with the same secrets as the live app. Set in it: `PORT=3010` (nginx then needs no change).

Build (the live folder is not touched):

```bash
cd ~/competition-manager-rust && git pull && pnpm install --frozen-lockfile && pnpm build && (cd api && ~/.cargo/bin/cargo build --release -j2)
```

## Switch
1. Back up: `pg_dump "<DATABASE_URL without ?schema=public>" -Fc -f ~/backups/competition-$(date +%F-%H%M).dump`
2. Apply the migration: `cd ~/competition-manager-rust && (set -a; . ~/competition-manager-upgrade/.env; set +a; pnpm db:deploy)`
3. If `~/competition-manager-upgrade/public/uploads` exists, copy it to `api/public/uploads` (on 2026-12-22 there was nothing to copy).
4. Stop the old server by its process id (the `next dev ... -p 3010` process).
5. Start the new one as a service, so it comes back after a reboot. `/etc/systemd/system/competition.service`:

```ini
[Unit]
Description=Competition Manager
After=network.target postgresql.service

[Service]
User=ubuntu
WorkingDirectory=/home/ubuntu/competition-live/api
ExecStart=/home/ubuntu/competition-live/api/competition-manager
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now competition
```

6. Check: `curl -s https://competition.161-153-51-208.sslip.io/api/health`, sign in, open the dashboard, try the judge app on a phone. People may have to sign in again.

## Go back
`sudo systemctl disable --now competition`, then start the old app again from `~/competition-manager-upgrade` (`pnpm dev -H 0.0.0.0 -p 3010`). The added table does no harm to it; no database restore is needed.
