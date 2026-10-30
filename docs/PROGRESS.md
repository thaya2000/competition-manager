# Progress

Phases 0-8 of README section 10 are implemented. Typecheck, lint and 171 unit tests pass; every staff route loads against the seeded database, and registration was exercised end to end in a browser.

- [x] Phase 0: foundations (tokens, shell, auth, roles, i18n EN/TA, audit, shared components, CI)
- [x] Phase 1: edition wizard and clone, categories, competitions, schemes, rooms, settings
- [x] Phase 2: registration, entries, people and merge, import wizard, participant slips
- [x] Phase 3: counts, round planner, seating, judges and access codes, PDF pipeline and print center
- [x] Phase 4: mark entry, scoring, ranking, locking, admin unlock
- [x] Phase 5: advancement, approval, dashboard, live board, public results
- [x] Phase 6: certificates, templates, verification
- [x] Phase 7: judge app
- [~] Phase 8: Tamil pass drafted (needs native review: docs/TRANSLATIONS.md), user guide and backups documented; still to do: axe pass, preview-deployment E2E, Lighthouse

## Known follow-ups
- Round length is not stored (seating clash detection uses an on-screen value); add `Round.durationMinutes`.
- Mark entry uses its own grid; migrate to the shared KeyboardGrid.
- Certificate batches over 50 are separate PDFs (no zip yet); judge cards are printed from a one-time code view.
- Round labels ("Heat A", "Final") are stored in English.
- Deactivated users keep an existing session until it expires (12 h).
