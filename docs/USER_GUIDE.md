# Competition Manager: user guide

For organizers and data entry staff. The app works in English and Tamil: switch language on the sign-in screen or from the top bar at any time.

> Screenshots: capture each screen at phone width and desktop width and save them under `docs/screenshots/` using the names in brackets, for example `![Dashboard](screenshots/dashboard.png)`.

## Who can do what

| | Admin | Organizer | Data entry |
|---|:-:|:-:|:-:|
| Manage staff users | yes | | |
| Set up edition, categories, marking schemes | yes | yes | |
| Register participants, import spreadsheets | yes | yes | yes |
| Plan rounds, seating, print sheets | yes | yes | |
| Enter marks from paper and submit sheets | yes | yes | yes |
| Unlock a submitted sheet, approve winners | yes | | |
| Certificates | yes | yes | |
| View audit log | yes | read only | |

## 1. Signing in [screenshots/login.png]

1. Open the site and enter your email and password. Use the eye icon to check what you typed.
2. If you see "Please wait a moment", there were too many attempts. Wait a few minutes and try again.
3. Judges do not sign in here: choose "Judge? Enter your code".

Ask an admin to reset your password if you forget it.

## 2. Dashboard [screenshots/dashboard.png]

Shows the current edition at a glance: registrations, rounds in progress, marks waiting to be locked and results waiting for approval. Choose another edition from the selector in the top bar.

## 3. Setting up an edition (organizers) [screenshots/setup.png]

Under **Setup**: edition dates and settings, age categories and competitions, marking schemes (criteria and maximum marks), rooms and certificate templates. Everything shown to participants and on certificates comes from this data, in both languages.

Next: register participants.

## 4. Registering participants [screenshots/register.png]

1. **Register**: search first. If the person exists, link them; otherwise create them. Possible duplicates are flagged.
2. Pick the age category, then tick the competitions. An index number is issued automatically.
3. **Entries** lists everyone; filter by category, competition or status. Withdraw an entry instead of deleting it.
4. **Import** loads a spreadsheet. Review the preview: rows are marked new, linked or skipped. Nothing is saved until you confirm.

Next: counts and planning.

## 5. Planning, seating and printing [screenshots/planning.png]

1. **Counts and planning** shows participants per competition and suggests direct final or heats and final.
2. **Rounds** creates heats and finals, assigns room and time.
3. **Seating** allocates seats and flags clashes where one person is in two places at once.
4. **Judges** adds judges and issues access codes.
5. **Print center** prints attendance and mark sheets.

## 6. Entering marks from paper [screenshots/marks.png]

1. Open **Mark entry** and choose the round and judge sheet.
2. Type each mark. Values outside the allowed range are rejected immediately. Absent participants are marked absent, not zero.
3. **Submit** locks the sheet. A locked sheet cannot be edited. Only an admin can unlock it and must give a reason, which is recorded.

Digital judges mark on their own phones; you will see their sheets appear and lock here.

## 7. Results and approval [screenshots/results.png]

Results are calculated from locked sheets only. Ties are shown clearly. Organizers confirm who advances from heats to the final. An admin approves winners, which publishes them to the live board if public results are enabled.

## 8. Certificates [screenshots/certificates.png]

Choose the kind (winner, participation, judge), the language and the scope, preview the first certificate, then generate. Download the batch and mark it printed so it is not printed twice. Each certificate has a QR code that opens a public verification page.

## 9. Admin (admins only)

**Users**: add a user with a temporary password of at least 10 characters (use Generate), change role or language, reset a password, deactivate or reactivate. You cannot deactivate yourself, and the last active admin cannot be removed.

**Audit log**: a permanent timeline of every change. Filter by actor, action, entity, date range and edition. Open a row to see what changed, with changed fields highlighted. Organizers can read it; nobody can edit it.

**Export everything**: downloads one Excel workbook of the whole edition as an extra backup. See `docs/BACKUPS.md`.

## Tips

- Everything works on a phone. Tables turn into cards on small screens.
- A status is always shown as text as well as colour.
- If a page fails to load, use "Try again". Your changes are saved when you see the confirmation, not before.
- Gold is used only for winners.
