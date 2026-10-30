# Backups and restore

Three layers, from most to least convenient. Use at least the first two before event day.

## 1. Neon point-in-time restore (production)

Neon keeps a write-ahead history, so you can restore the database to any moment within the retention window (shorter on the free plan, longer on paid plans; check the project's Settings, Storage).

Restore in place (undo a mistake):
1. Open the Neon console, select the project, then **Branches**.
2. Choose the `main` branch and click **Restore** (or **Time Travel** to inspect first).
3. Pick a timestamp from just before the mistake. Prefer **Restore to a new branch** first, check the data, then restore the real branch.
4. Neon keeps the pre-restore state as a backup branch (`main_old_...`). Keep it until you are sure.
5. Connection strings do not change when restoring in place. If you restored to a new branch, update `DATABASE_URL` and `DIRECT_URL` in Vercel and redeploy.

Good habits:
- Create a named branch (for example `before-event-day`) the evening before the event and before any import of a large spreadsheet.
- Restoring discards everything after the chosen time, including marks entered since. Record the time you restore and re-enter missing data from paper sheets.
- Check the audit log afterwards (Admin, Audit log) to see which actions are missing.

## 2. Export everything (XLSX)

Admin, Export (`/admin/export`) downloads one workbook with every table for the selected edition: people, entries, rounds, marks, results, awards, certificates and the audit log. Passwords and access code hashes are never included. It is a readable safety net, not a restore format: use it to keep a copy off the system or to rebuild by hand if everything else fails. The file contains personal data of minors; store it securely.

Take one after registration closes, after each competition day and after winners are approved.

## 3. Local pg_dump (development, or a self-hosted database)

Dump (custom format, compressed):

```
pg_dump --format=custom --no-owner --file=competition-$(date +%F).dump "$DIRECT_URL"
```

On Windows PowerShell:

```
pg_dump --format=custom --no-owner --file="competition-$(Get-Date -Format yyyy-MM-dd).dump" $env:DIRECT_URL
```

Use the direct (non-pooled) connection string. Restore into an empty database:

```
createdb competition_restore
pg_restore --no-owner --dbname=competition_restore competition-2026-01-01.dump
```

Or into an existing local database, replacing its contents:

```
pg_restore --clean --if-exists --no-owner --dbname="postgresql://postgres:postgres@localhost:5432/competition" competition-2026-01-01.dump
```

Notes:
- The `pg_dump` major version must be at least the server version.
- Plain Postgres is used throughout, so the same dump restores into Supabase (see README section 18).
- Uploaded files (certificate backgrounds, logos) live in object storage, not in the database. Copy that bucket separately.

## Event-day checklist

- [ ] Neon branch `before-event-day` created
- [ ] Export everything downloaded and stored off-device
- [ ] At least two active admins (Admin, Users)
- [ ] Everyone knows where paper mark sheets are kept until results are approved
