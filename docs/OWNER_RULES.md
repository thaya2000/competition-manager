# Owner rules and defaults (confirmed by the owner on a voice call, 2026-12-20)

Source: owner's own words. Principle: make everything configurable where it can change; default values below.
Unverified: how much of this the current app already supports. Check each row against the code and README before relying on it.

## The event
- One organization, one competition event per year (an "edition").
- Age groups are predefined (examples: pre-LKG, LKG, UKG, grade 1, 2, 3 ... mid age, high age). Can be made dynamic if needed.
- Each age group has its own predefined set of competitions. Participants pick any competitions available in their group.
- **Age group is decided by school grade** (not date of birth). Date of birth is collected as information only.
- No limit on how many competitions one participant can enter within their age group.

## Registration data collected
First name, last name, date of birth, school, current grade, address, parent mobile number, email.
- Today: the organizer collects details and enters participants manually. This continues after the deadline (late entries allowed, added by the organizer).
- **Future phase: self-registration** by parents/participants through a public form. Do not lose this; keep the data model ready for it.

## Rounds and formats (decided per competition after registration closes)
- Default format: **single round, straight to a final**. Pre-rounds (heats) are switched on by the organizer only for busy competitions.
- **Heat size: no default.** The organizer decides per competition after seeing the entry count (for 35 entries they might split in halves). Idea: the app may suggest a split, the organizer accepts or changes it.
- **Advance from each heat: default 5**, changeable per competition. Example: 100 entries -> 5 heats of 20 -> top 5 of each -> 25 in the final.
- **Finalists: default 5**, changeable per competition. For a small competition, the top 5 are picked directly.

## Marking
- Marking sheet = list of participants with a column per criterion and a final mark.
- **Judges per competition: default 3**, changeable per competition.
- **Final score = average of the judges' marks.**
- **Max mark per criterion: default 10**, changeable per competition.
- Marks come from paper (typed in) now; judges marking in the app (code or QR) later.

## Results
- All finalists are ranked (1st to 5th, as many as the finalist count). Positions follow the finalist count if it changes.
- **Ties share the place, and the next place is skipped** (two tied for 2nd -> next is 4th; standard competition ranking 1, 2, 2, 4).
- Winners are approved by an admin before certificates are printed (from the project spec).

## Certificates
- **Default: only the ranked winners (1st to 5th) get a certificate.**
- **Participation certificates are a setting**, per competition or per age group (example: LKG and UKG children may all get one). Off by default.
- Certificate must show the place (first, second, ...).
- **Design/template: the owner will supply it after development.** Build a configurable template with a sample design for now; swapping in the real artwork later is a small job, not a blocker.

## Winner approval
- **Admin and organizer can both approve winners** before certificates print.
- **Only the admin can undo an approval and correct marks** after a mistake is found.
- Note: the earlier project spec says the admin approves; this rule widens it to the organizer. Check the app's permission table (`src/lib`, `requireCan`) and update it.

## Judge sign-in
- **Judges use a one-day QR code / link, not a normal account.** It works only for that day and their assigned competition. (Matches the existing spec: one-day code or QR link.)

## Who sees results
- Results stay with the organizers. No public results page for parents or participants.
- The dashboard may show the **prize order** (1st, 2nd, 3rd, 4th, 5th and who they are) **without the scores**.
- Check what the existing dashboard and the public `board` / `verify` routes (`src/app/board`, `src/app/verify`) show, and keep scores hidden there.

## Age groups
- **Set up once, as one global list, and reused every year.** No yearly editing needed.
- Every competition links to the shared list (no per-competition copies). A rename happens in one place and updates everywhere.
- **Gap to fix:** in the current app, `AgeCategory` belongs to an edition (`editionId`, unique per edition + code), so each year has its own copy. To match this rule, make age groups global (or auto-copy them into each new edition) and keep the Tamil names (`nameTa`).

## Marking columns and printable sheets (owner's rule, then code check 2026-12-20)
Owner rule: each competition has its own marking columns (e.g. Speech: skill 1, skill 2, skill 3, 4 to 5 columns), fully dynamic. A judge's marks are added up, then all judges are averaged for the final score. Professional printable sheets for judges must exist next to the digital phone marking.

Code check (reading the schema and `src/domain`, not yet tried by hand in the running app):
- **Matches:** `MarkingScheme` holds any number of `Criterion` rows (name, Tamil name, `maxMarks`, `step` default 0.5, sort order). A competition points to a scheme, and a round can override it (`schemeOverrideId`). So columns are dynamic per competition and per round.
- **Matches:** `scoring.ts` does exactly "sum per judge (`judgeTotal`), then average the judges (`averageScore`)", exact to 4 decimals. Marks are validated against max and step.
- **Matches:** `ranking.ts` gives tied scores the same place; mode `STANDARD` skips the next place (1, 2, 2, 4), `DENSE` does not. The edition setting `rankingMode` defaults to `STANDARD`, which is the owner's rule.
- **Matches:** `src/components/print/mark-sheets.tsx` prints an A4 portrait sheet, one per judge per round, with a column per criterion, a total with the max, and a judge signature line, in English or Tamil. Other print kinds: attendance lists, door lists, registration slips.
- **To verify:** the default max of 10 per criterion (the schema has no default; check the seed and the "new criterion" form). Also test the printed sheet visually (layout, Tamil font, many columns) and compare against the owner's real paper sheet when they have one.
- **Gap, minor:** schemes belong to an edition (`MarkingScheme.editionId`), so they are copied per year, like age groups. Decide whether to make them reusable across years.

## Returning participants (one person record for all years)
Owner rule: the same children usually return every year, so a person is created once and each year's registration links to it. Stable details live on the person; yearly details (grade, school, age group, index number) live on that year's registration.

Code check (2026-12-20, read-only): **already built this way.**
- `Person` is permanent (name, Tamil name, date of birth, address, phone, email, guardian, `personCode` like P-00342). `Entry` is the yearly registration (edition, age group, index number, school, grade) and is unique per person per edition.
- `src/domain/duplicates.ts` finds returning people by normalized name + date of birth + phone, returning "exact" and "likely" matches (typo-tolerant), and the seed even contains a near-duplicate pair on purpose (P-00241 / P-00401).
- To verify in the running app: that registration offers "pick existing person" first, that a returning child keeps their history, and that the CSV import also matches existing people instead of creating copies.
- **Decision (owner): staff must confirm contact details each year.** Phone and address carry over from the person record, but when a returning child is registered, show them pre-filled and require staff to confirm or update them before saving. Check whether the current registration screen does this; if not, add it.

## Index numbers
- **Owner rule: a fresh index number every year** (the lifelong identity is the person code, e.g. P-00342, which never changes).
- Code check (2026-12-20): **already built this way.** The counter belongs to the edition (`IndexCounter`, keyed by edition + scope), so each year restarts. The format is configurable: default pattern `{YY}-{CAT}-{SEQ:4}` (year, age group code, 4-digit sequence), and the sequence can run per edition or per age group. Demo data shows `25-JR-0001` for 2025 and `26-JR-0001` for 2026.
- **Decision (owner): the index number format must stay configurable and customizable by the organizer. Do not hard-code or decide it for them.** The current pattern tokens ({YYYY}, {YY}, {CAT}, {SEQ:n}) and per-edition or per-age-group sequence already allow this; keep it in the Rust version, and verify there is a settings screen with a live preview.

## Rooms, places and timetable (owner's rules)
- The rooms/places **vary every year**; each room has a **capacity** (how many people it holds).
- A room can host **several competitions in sequence** on a day.
- Each competition or heat has an **expected duration**, predefined, so the app knows how long it takes.
- Each room can have **blocked times** (e.g. lunch, maintenance) when nothing can be scheduled.
- The app **auto-generates a timetable draft**; the organizer then fixes it with a **drag-and-drop interface** (move items between rooms and time slots). Moves are checked immediately and warn on: room capacity exceeded, blocked time, room double-booked.
- **A participant entered in two competitions must never be scheduled in two places at once** (avoid; at minimum warn).
- Owner note: this is a common pain in competition management, so it should be handled well.

**Waiting-time priority (owner rule, from the voice call):**
- Hard rules (never broken): no clashes, no child in two places at once, room capacity and blocked times respected.
- Soft preference: when the timetable is auto-generated, **reduce the waiting gaps between a child's competitions** (no event in the morning and the next in the evening).
- The organizer **chooses which age groups get priority for less waiting time** when generating (example: LKG and UKG first). Older age groups can tolerate more waiting. These priorities can be changed and the timetable regenerated.
- Understood as per age group. Not confirmed whether it also needs to be per competition; ask if it comes up.

**Best-overall timetable (owner rule):** the generator should search many possible timetables and pick the **best overall one**, minimizing waiting time for everyone (total waiting across all participants), with the age-group priorities above as the tie-breaker/weight. It is an optimization problem, not just a first valid layout. Suggested approach: build a valid timetable first, then improve it (local search or constraint solver), show the total and per-age-group waiting as a score, and let the organizer regenerate with changed priorities. Keep it fast enough for ~1,000 participants.

Code check (2026-12-20, read-only, quick): **only partly built.**
- Exists: `Room` (name, building, capacity, notes, per edition), and each `Round` can have a room, a start time (`scheduledAt`) and `durationMinutes` (default 60), plus seating by room capacity.
- Not found: room blocked times, automatic timetable generation, a drag-and-drop timetable screen, clash checks for rooms, and a check that one participant is not in two places at once. Verify in the running app before building (search `src/domain` shows no scheduling logic).
- This is the biggest new feature so far. Plan it as its own phase: domain scheduling logic first (pure functions with tests), then API, then the timetable screen. The project already includes dnd-kit for drag and drop.

## Open questions
The first round is answered. Ask the owner what else to cover next (for example: spreadsheet import columns, rooms and seating rules, dashboard layout).
