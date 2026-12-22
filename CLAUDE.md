# CLAUDE.md

Project: Competition Manager. README.md is the full spec and the source of truth.
New session? Read docs/HANDOFF.md first (VM state, decisions, next steps), then docs/RUST_MIGRATION_PLAN.md.

## Rules
- Nothing hard-coded: categories, competitions, criteria, marks, counts, certificate texts come from the database.
- Business logic lives in src/domain as pure functions with unit tests. No Next/Prisma/React imports there.
- Server Actions (src/server/actions): zod validate -> requireCan() -> transaction -> writeAudit -> revalidatePath.
- No UI string literals: next-intl. Messages are split per feature: messages/<en|ta>/<namespace>.json (namespace = file name). Add every key to both locales.
- UI rules: follow docs/UI_RULES.md on every screen (brief, bulb hints, no plain browser controls, glass).
- Design: README section 8 + the apple-design and mobile-native skills (.claude/skills). Every list has empty, loading and error states. Responsive down to phones; 44px touch targets; hover styles only under (hover:hover).
- Shared primitives: src/components (ui/, page-header, status-badge, states, stat-card). Nav in src/lib/nav.ts.
- Plain Postgres only (portable to Supabase). Next.js here has breaking changes: check node_modules/next/dist/docs before using unfamiliar APIs.
- Commit small, with brief professional messages; no co-author trailers.

## Commands
pnpm dev | pnpm typecheck | pnpm lint | pnpm test | pnpm db:migrate | pnpm db:seed | pnpm db:reset
