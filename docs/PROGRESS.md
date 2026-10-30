# Progress

Phases 0-8 of README section 10 are implemented and verified: typecheck and lint clean, 263 unit/security tests pass, every route loads against the seeded database, axe checks pass on the main screens.

Exercised end to end in a browser on seeded data: registration; Under 10 Speech (single round: plan, seat, judges, paper marking, auto-lock, approve, publish, board, certificates, PDFs); Junior Speech (4 heats, advancement, final); judge app on a phone viewport (code and QR sign-in, marking, submit, isolation, revocation, rate limiting); 500-row import with idempotent re-import.

## Remaining
- Tamil copy is draft quality: native review via docs/TRANSLATIONS.md.
- Dark theme, judge session pages and real-device (iOS/Android) checks not done.
- Judge cards print from a one-time code view; certificates show grade text in English on Tamil certificates.
- Import report lists failed rows without the specific reason (shown in the review step).
- No warning when a judge is assigned to two simultaneous rounds.
- Passwords use bcrypt (README suggests argon2id).
- Production deploy (Vercel + Neon), E2E against a preview deployment and Lighthouse run.
