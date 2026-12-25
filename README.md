# Competition Manager

A web application for running an **annual multi-category competition** (speech, essay, recitation, art, and so on) from start to finish: registration, planning heats and finals, seating, mark sheets, marking (on paper or by judges on a phone or tablet), results, winner approval, and bulk certificate printing, in **English and Tamil**.

This README is the **complete build specification**. It is written so that Claude Code (or any developer) can build the whole application step by step from an empty repository. Read sections 1 to 9 for *what* to build and section 10 onward for *how and in what order*.

> **For Claude Code:** treat this file as the source of truth. Build phase by phase (section 10). Do not skip acceptance criteria. Do not hard-code any category, competition, criterion, mark, count, or certificate text. Everything is configured by organizers in the app.

---

## Table of contents

1. [Goals and scope](#1-goals-and-scope)
2. [Glossary](#2-glossary)
3. [Tech stack](#3-tech-stack)
4. [Roles and permissions](#4-roles-and-permissions)
5. [Data model](#5-data-model)
6. [Business rules](#6-business-rules)
7. [Workflows, end to end](#7-workflows-end-to-end)
8. [Design system and UX](#8-design-system-and-ux)
9. [Screens](#9-screens)
10. [Build plan (phases, tasks, acceptance criteria)](#10-build-plan)
11. [Repository structure](#11-repository-structure)
12. [Environment variables](#12-environment-variables)
13. [Database, migrations, and seed data](#13-database-migrations-and-seed-data)
14. [Internationalization (English and Tamil)](#14-internationalization-english-and-tamil)
15. [PDF generation (certificates and sheets)](#15-pdf-generation)
16. [Testing](#16-testing)
17. [Deploying to Vercel](#17-deploying-to-vercel)
18. [Moving the database to Supabase later](#18-moving-the-database-to-supabase-later)
19. [Security checklist](#19-security-checklist)
20. [Working with Claude Code: first prompt and CLAUDE.md](#20-working-with-claude-code)

---

## 1. Goals and scope

### The situation

- The competition runs **once a year**. Most participants return every year; some are new.
- Around **500 to 1,000 participants** per year, **1 to 4 staff** using the system at the same time.
- Participants are grouped into **age categories**. Each age category has its **own set of competitions** (for example "Junior: Speech, Essay"; "Senior: Speech, Essay, Debate").
- A participant registers once per year, in one age category, and chooses one or more competitions in that category.
- Registration is **manual today** (paper forms typed in by staff), and later may arrive as a spreadsheet.
- After registration closes, organizers look at the **counts** per category and competition and decide the **format**:
  - **Single round**: few participants (around 25 or fewer). One sitting, winners chosen directly.
  - **Heats then final**: many participants (around 100). Organizers split them into groups (heats), decide how many advance from each heat, and the advancing participants compete in a **final** that is scored fresh.
- **Marking** is done by judges using **organizer-defined criteria** (for example Speech: Content 40, Delivery 30, Language 20, Time 10). Today judges mark on **printed sheets** and one person types the marks in. Later judges will mark **directly in the app** using a one-day code or QR link.
- Winners are identified, **approved by an admin**, and **certificates** (winner and participation, English and Tamil) are printed in bulk.

### Must-haves

- Fully digital system that **also supports the manual paper process**. Organizers choose per round whether marks come from paper (typed in) or from the judge app.
- **Nothing hard-coded**: categories, competitions, criteria, max marks, heat sizes, number advancing, number of winners, certificate wording are all configured in the app.
- **English and Tamil from day one**, including Tamil in the UI and in PDFs.
- A **polished, elegant, attractive, easy-to-understand** interface. The main dashboard shows **live results** as well as registration, marking, and certificate status.

### Non-goals (for now)

- No offline mode (the venue has reliable internet).
- No online self-registration by the public (may be added later; the data model allows it).
- No payments.
- Certificate *design* is fixed by the organizers; we build a configurable template with a sample design and swap in the real artwork later.

---

## 2. Glossary

| Term | Meaning |
|---|---|
| **Edition** | One year's event, for example "2026". Everything except people and staff users belongs to an edition. |
| **Person** | A participant's permanent identity across years (name, date of birth, contact details). |
| **Entry** | A person's registration for one edition: index number, school, grade, age category. |
| **Index number** | The participant number for that edition, printed on sheets and used by judges. New each year. |
| **Age category** | A grouping such as "Under 10", "Junior", "Senior". Chosen at registration (an input, not computed). |
| **Competition** | An event inside an age category, for example "Junior Speech". |
| **Participation** | One entry taking part in one competition (an entry can have several). |
| **Format** | `SINGLE` (one round) or `HEATS_FINAL` (heats then a final). |
| **Round** | One sitting that is marked: the single round, one heat, or the final. |
| **Marking scheme** | An ordered list of **criteria**, each with a name and maximum marks. |
| **Mark sheet** | One judge's marks for one round (paper or digital). |
| **Room** | A physical place where a round happens; has a capacity used for seating. |
| **Access code** | A short, one-day code (and QR link) that lets a judge mark their assigned rounds. |

---

## 3. Tech stack

Everything runs on **Vercel** (frontend and backend in one Next.js app) with **PostgreSQL**. Each choice below is the simplest well-supported option that fits.

| Concern | Choice | Why |
|---|---|---|
| Framework | **Next.js (latest stable, App Router) + TypeScript (strict)** | One codebase for UI and server; first-class on Vercel; Server Actions and Route Handlers remove the need for a separate API server. |
| Database | **PostgreSQL**, hosted on **Neon** (via the Vercel Marketplace) | Serverless Postgres that plugs straight into Vercel. Standard Postgres, so moving to Supabase later is a dump and restore. |
| ORM and migrations | **Prisma** | Portable schema, typed client, simple migrations, works with Neon and Supabase. Keep to plain Prisma features (no provider-specific extensions) so the database stays portable. |
| Auth (staff) | **Auth.js (NextAuth v5)** with the Credentials provider, JWT sessions, passwords hashed with **argon2** (or bcrypt if argon2 fails to build on Vercel) | Email and password for a handful of staff; no third-party login needed. Independent of the database host. |
| Auth (judges) | **Custom one-day access codes** + signed, httpOnly cookie (**jose**) | Judges should not need accounts. Code or QR link, valid only for the event day(s) and only for assigned rounds. |
| UI components | **Tailwind CSS** + **shadcn/ui** (Radix primitives) + **lucide-react** icons | Accessible, beautiful defaults, fully themeable; components live in the repo so we own them. |
| Forms and validation | **react-hook-form** + **zod** (shared schemas client and server) | One validation definition used in forms, Server Actions, and imports. |
| Tables | **TanStack Table** | Sorting, filtering, pagination, column visibility for people, entries, and results lists. |
| Data fetching / live updates | Server Components + **TanStack Query** polling (every 5 to 10 seconds) for live dashboards | Simple and reliable on Vercel; no websocket server. 1 to 4 users means polling cost is trivial. |
| Charts | **Recharts** | Registration and progress charts on the dashboard. |
| i18n | **next-intl** | Mature App Router support, ICU messages, locale switching without URL churn. |
| Fonts | **Inter** + **Noto Sans Tamil** (UI); **Cormorant Garamond** / **Noto Serif Tamil** (certificates) via `next/font` and bundled `.woff2` files | Tamil renders correctly in both browser and PDF. |
| PDF | **HTML templates rendered to PDF with headless Chromium**: `puppeteer-core` + `@sparticuz/chromium` in a Vercel Function. Fallback: a print-optimized page and the browser's print dialog. | Chromium shapes Tamil text perfectly (JS PDF libraries often break Tamil conjuncts). Same HTML can be previewed on screen. |
| Spreadsheet import | **exceljs** (`.xlsx`) + **papaparse** (`.csv`) | Maintained, run in Node and browser. |
| Spreadsheet export | **exceljs** | Download entries, results, and counts. |
| QR codes | **qrcode** | Judge links and certificate verification codes. |
| File storage | **Vercel Blob** behind a small `storage` interface | Certificate backgrounds, logos, signatures, import files. Swappable for Supabase Storage. |
| Rate limiting | Simple Postgres-backed limiter (table `RateLimit`) | Protects login and judge code entry without another service. |
| Testing | **Vitest** (unit and integration), **Playwright** (end-to-end) | Fast unit tests for ranking and advancement logic; E2E for the critical flows. |
| Lint and format | **ESLint** + **Prettier** + `tsc --noEmit` | Standard. |
| Package manager | **pnpm** | Fast, strict. |

**Use the latest stable versions** at build time and check the official docs for each library (APIs for Next.js, Auth.js, Prisma, and next-intl change between majors).

---

## 4. Roles and permissions

Staff users have exactly one role. Judges are not staff users.

| Capability | Admin | Organizer | Data entry | Judge (code) |
|---|:-:|:-:|:-:|:-:|
| Manage staff users and roles | ✓ | | | |
| Create / edit editions, settings, certificate templates | ✓ | ✓ | | |
| Configure categories, competitions, marking schemes, rooms | ✓ | ✓ | | |
| Register participants, edit entries, import spreadsheets | ✓ | ✓ | ✓ | |
| Plan rounds, heats, seating; print sheets | ✓ | ✓ | | |
| Manage judges and issue access codes | ✓ | ✓ | | |
| Type in marks from paper sheets | ✓ | ✓ | ✓ | |
| Submit (lock) a mark sheet | ✓ | ✓ | ✓ | own sheets only |
| **Unlock** a locked mark sheet (with reason) | ✓ | | | |
| Confirm advancement to final | ✓ | ✓ | | |
| **Approve winners** / publish results | ✓ | | | |
| Generate and print certificates | ✓ | ✓ | | |
| View audit log | ✓ | ✓ (read) | | |
| See dashboard and results | ✓ | ✓ | ✓ | own rounds only |

Implement permissions as a single `can(user, action, resource?)` helper in `src/lib/auth/permissions.ts` and call it in **every** Server Action and Route Handler (not only in the UI).

---

## 5. Data model

### 5.1 Key decisions

- **Person is permanent; Entry is per year.** A returning participant keeps the same `Person` row; each year gets a new `Entry` with a new index number, that year's school, grade, and age category.
- **Primary keys are system IDs (cuid)**, not name + date of birth. Name + date of birth is used for **duplicate detection and warnings** only, because real data has typos, name changes, and twins with the same birthday are rare but possible.
- Each person also gets a short human-friendly **person code** (for example `P-00342`) for lookups across years.
- **Optional Tamil names** on Person (`firstNameTa`, `lastNameTa`) so Tamil certificates show the name in Tamil script.
- **School and grade live on Entry**, because they change each year. On re-registration the form **suggests last year's school** and **last year's grade + 1**.
- Marking schemes are **data**: criteria rows with max marks. A competition uses one scheme; a final may override it.
- **Marks are stored per judge, per criterion, per participant, per round.** Totals and ranks are derived and cached in `RoundResult` so they can always be recomputed.
- **Everything important is audited** in `AuditLog` (who, what, when, before, after, reason).

### 5.2 Entity diagram (overview)

```
Person 1───* Entry *───1 Edition
                │
                ├──* Participation *───1 Competition *───1 AgeCategory *───1 Edition
                │         │                    │
                │         │                    └──1 MarkingScheme 1───* Criterion
                │         │
                │         └──* RoundSeat *───1 Round *───1 Competition
                │                   │          │  └──? Room
                │                   │          └──* JudgeAssignment *───1 Judge ──* AccessCode
                │                   │
                │                   └──* Mark *───1 MarkSheet (Round × Judge)
                │                   └──1 RoundResult
                │
                └──* Certificate *───1 CertificateTemplate

User (staff) ── AuditLog
```

### 5.3 Prisma schema sketch

This is a sketch. Claude Code should turn it into `prisma/schema.prisma`, add `@@map` snake_case table names if preferred, and refine as needed while keeping the shape.

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}

// ───────────── Staff and access ─────────────

enum Role { ADMIN ORGANIZER DATA_ENTRY }

model User {
  id           String    @id @default(cuid())
  name         String
  email        String    @unique
  passwordHash String
  role         Role
  locale       String    @default("en")   // "en" | "ta"
  active       Boolean   @default(true)
  lastLoginAt  DateTime?
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt
}

model RateLimit {
  key       String   @id          // e.g. "login:1.2.3.4" or "judge:1.2.3.4"
  count     Int
  resetAt   DateTime
}

// ───────────── People (permanent) ─────────────

model Person {
  id          String   @id @default(cuid())
  personCode  String   @unique              // "P-00342", sequential
  firstName   String
  lastName    String
  firstNameTa String?                       // Tamil script, optional
  lastNameTa  String?
  dateOfBirth DateTime @db.Date
  address     String?
  phone       String?
  email       String?
  guardianName  String?
  guardianPhone String?
  notes       String?
  // normalized copies for duplicate detection (lowercased, trimmed, diacritics/space-collapsed)
  firstNameNorm String
  lastNameNorm  String
  entries     Entry[]
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  @@index([lastNameNorm, firstNameNorm, dateOfBirth])
  @@index([phone])
}

// ───────────── Edition (one year) ─────────────

enum EditionStatus { DRAFT REGISTRATION PLANNING COMPETING RESULTS ARCHIVED }

model Edition {
  id              String        @id @default(cuid())
  year            Int           @unique
  name            String                     // "Annual Competitions 2026"
  nameTa          String?
  status          EditionStatus @default(DRAFT)
  startDate       DateTime?     @db.Date
  endDate         DateTime?     @db.Date
  venue           String?
  indexPattern    String        @default("{YY}-{CAT}-{SEQ:4}") // see 6.2
  rankingMode     RankingMode   @default(STANDARD)            // see 6.6
  participationCertsForAbsent Boolean @default(false)
  publicResultsEnabled Boolean @default(false)
  logoUrl         String?
  ageCategories   AgeCategory[]
  entries         Entry[]
  rooms           Room[]
  judges          Judge[]
  markingSchemes  MarkingScheme[]
  certificateTemplates CertificateTemplate[]
  createdAt       DateTime      @default(now())
  updatedAt       DateTime      @updatedAt
}

model AgeCategory {
  id          String   @id @default(cuid())
  editionId   String
  edition     Edition  @relation(fields: [editionId], references: [id], onDelete: Cascade)
  code        String                      // "U10", "JR", used in index numbers
  name        String
  nameTa      String?
  description String?                     // e.g. "Born 2016–2017" (informational only)
  sortOrder   Int      @default(0)
  competitions Competition[]
  entries     Entry[]

  @@unique([editionId, code])
}

// ───────────── Competitions and marking ─────────────

enum CompetitionFormat { SINGLE HEATS_FINAL }
enum MarkSource { PAPER DIGITAL }          // how marks arrive for a round

model Competition {
  id              String            @id @default(cuid())
  ageCategoryId   String
  ageCategory     AgeCategory       @relation(fields: [ageCategoryId], references: [id], onDelete: Cascade)
  code            String                        // "SPEECH"
  name            String                        // "Speech"
  nameTa          String?
  description     String?
  format          CompetitionFormat?            // null until decided after counts
  markingSchemeId String
  markingScheme   MarkingScheme     @relation(fields: [markingSchemeId], references: [id])
  winnerPlaces    Int               @default(3) // how many places get winner certificates
  advancePerHeat  Int?                          // for HEATS_FINAL, set by organizer
  defaultJudges   Int               @default(3)
  sortOrder       Int               @default(0)
  participations  Participation[]
  rounds          Round[]

  @@unique([ageCategoryId, code])
}

model MarkingScheme {
  id         String       @id @default(cuid())
  editionId  String
  edition    Edition      @relation(fields: [editionId], references: [id], onDelete: Cascade)
  name       String                       // "Speech scheme 2026"
  nameTa     String?
  criteria   Criterion[]
  competitions Competition[]
  rounds     Round[]                      // rounds overriding the competition scheme
}

model Criterion {
  id          String        @id @default(cuid())
  schemeId    String
  scheme      MarkingScheme @relation(fields: [schemeId], references: [id], onDelete: Cascade)
  name        String                      // "Content"
  nameTa      String?
  description String?                     // guidance for judges
  maxMarks    Decimal       @db.Decimal(6,2)
  step        Decimal       @default(0.5) @db.Decimal(4,2) // allowed increment
  sortOrder   Int           @default(0)
  marks       Mark[]
}

// ───────────── Registration (per year) ─────────────

enum EntrySource { MANUAL IMPORT ONLINE }
enum EntryStatus { REGISTERED WITHDRAWN }

model Entry {
  id            String       @id @default(cuid())
  editionId     String
  edition       Edition      @relation(fields: [editionId], references: [id], onDelete: Cascade)
  personId      String
  person        Person       @relation(fields: [personId], references: [id])
  ageCategoryId String
  ageCategory   AgeCategory  @relation(fields: [ageCategoryId], references: [id])
  indexNumber   String                     // "26-JR-0042"
  indexSeq      Int                        // numeric part, for sorting
  school        String
  grade         String                     // string: "Grade 7", "O/L", "Year 9"
  status        EntryStatus  @default(REGISTERED)
  source        EntrySource  @default(MANUAL)
  certificateLocale String   @default("en")  // "en" | "ta"
  importBatchId String?
  notes         String?
  participations Participation[]
  certificates  Certificate[]
  createdById   String?
  createdAt     DateTime     @default(now())
  updatedAt     DateTime     @updatedAt

  @@unique([editionId, personId])       // one entry per person per year
  @@unique([editionId, indexNumber])
  @@index([editionId, ageCategoryId])
  @@index([school])
}

model Participation {
  id            String      @id @default(cuid())
  entryId       String
  entry         Entry       @relation(fields: [entryId], references: [id], onDelete: Cascade)
  competitionId String
  competition   Competition @relation(fields: [competitionId], references: [id])
  withdrawn     Boolean     @default(false)
  seats         RoundSeat[]
  award         Award?
  certificates  Certificate[]

  @@unique([entryId, competitionId])
}

model ImportBatch {
  id          String   @id @default(cuid())
  editionId   String
  fileName    String
  fileUrl     String?
  rowCount    Int
  createdCount Int     @default(0)
  linkedCount  Int     @default(0)  // matched existing Person
  skippedCount Int     @default(0)
  report      Json?                 // per-row outcome
  createdById String
  createdAt   DateTime @default(now())
}

// ───────────── Rounds, rooms, seating ─────────────

enum RoundStage  { SINGLE HEAT FINAL }
enum RoundStatus { DRAFT SEATED MARKING LOCKED PUBLISHED }

model Room {
  id        String  @id @default(cuid())
  editionId String
  edition   Edition @relation(fields: [editionId], references: [id], onDelete: Cascade)
  name      String                  // "Hall A"
  building  String?
  capacity  Int
  notes     String?
  rounds    Round[]
}

model Round {
  id             String        @id @default(cuid())
  competitionId  String
  competition    Competition   @relation(fields: [competitionId], references: [id], onDelete: Cascade)
  stage          RoundStage
  label          String                    // "Heat A", "Final", "Round"
  sequence       Int                       // ordering inside the competition
  markSource     MarkSource    @default(PAPER)
  schemeOverrideId String?
  schemeOverride MarkingScheme? @relation(fields: [schemeOverrideId], references: [id])
  roomId         String?
  room           Room?         @relation(fields: [roomId], references: [id])
  scheduledAt    DateTime?
  status         RoundStatus   @default(DRAFT)
  advanceCount   Int?                      // heats: how many advance (defaults from competition)
  seats          RoundSeat[]
  judges         JudgeAssignment[]
  sheets         MarkSheet[]
  publishedAt    DateTime?
  approvedById   String?                   // winner approval (SINGLE / FINAL)
  approvedAt     DateTime?

  @@unique([competitionId, sequence])
}

enum Attendance { UNKNOWN PRESENT ABSENT }

model RoundSeat {
  id              String        @id @default(cuid())
  roundId         String
  round           Round         @relation(fields: [roundId], references: [id], onDelete: Cascade)
  participationId String
  participation   Participation @relation(fields: [participationId], references: [id])
  seatNumber      Int                      // seat / speaking order
  attendance      Attendance    @default(UNKNOWN)
  advanced        Boolean       @default(false)  // heats only
  marks           Mark[]
  result          RoundResult?

  @@unique([roundId, participationId])
  @@unique([roundId, seatNumber])
}

// ───────────── Judges and marking ─────────────

model Judge {
  id         String   @id @default(cuid())
  editionId  String
  edition    Edition  @relation(fields: [editionId], references: [id], onDelete: Cascade)
  name       String
  title      String?                 // "Mr.", "Dr."
  phone      String?
  email      String?
  assignments JudgeAssignment[]
  accessCodes AccessCode[]
  sheets     MarkSheet[]
}

model JudgeAssignment {
  id       String @id @default(cuid())
  judgeId  String
  judge    Judge  @relation(fields: [judgeId], references: [id], onDelete: Cascade)
  roundId  String
  round    Round  @relation(fields: [roundId], references: [id], onDelete: Cascade)
  slot     Int                       // Judge 1, 2, 3 on the paper sheet

  @@unique([judgeId, roundId])
  @@unique([roundId, slot])
}

model AccessCode {
  id         String    @id @default(cuid())
  judgeId    String
  judge      Judge     @relation(fields: [judgeId], references: [id], onDelete: Cascade)
  codeHash   String    @unique        // sha256(code + pepper); the plain code is shown once
  linkTokenHash String @unique        // for QR links
  validFrom  DateTime
  validUntil DateTime
  revokedAt  DateTime?
  lastUsedAt DateTime?
  createdById String
  createdAt  DateTime  @default(now())
}

enum SheetStatus { DRAFT SUBMITTED }

model MarkSheet {
  id          String      @id @default(cuid())
  roundId     String
  round       Round       @relation(fields: [roundId], references: [id], onDelete: Cascade)
  judgeId     String
  judge       Judge       @relation(fields: [judgeId], references: [id])
  status      SheetStatus @default(DRAFT)
  source      MarkSource
  submittedAt DateTime?
  submittedByUserId String?           // data-entry user, when typed from paper
  submittedByJudge  Boolean @default(false)
  marks       Mark[]

  @@unique([roundId, judgeId])
}

model Mark {
  id          String     @id @default(cuid())
  sheetId     String
  sheet       MarkSheet  @relation(fields: [sheetId], references: [id], onDelete: Cascade)
  seatId      String
  seat        RoundSeat  @relation(fields: [seatId], references: [id], onDelete: Cascade)
  criterionId String
  criterion   Criterion  @relation(fields: [criterionId], references: [id])
  value       Decimal    @db.Decimal(6,2)
  updatedAt   DateTime   @updatedAt

  @@unique([sheetId, seatId, criterionId])
}

model RoundResult {           // cached, always recomputable from Mark
  id          String    @id @default(cuid())
  seatId      String    @unique
  seat        RoundSeat @relation(fields: [seatId], references: [id], onDelete: Cascade)
  judgeCount  Int
  average     Decimal   @db.Decimal(8,4)  // average of judge totals, full precision
  rank        Int?                         // null for absent
  computedAt  DateTime  @default(now())
}

// ───────────── Awards and certificates ─────────────

model Award {
  id              String        @id @default(cuid())
  participationId String        @unique
  participation   Participation @relation(fields: [participationId], references: [id], onDelete: Cascade)
  place           Int                         // 1, 2, 3 (ties share)
  approvedById    String
  approvedAt      DateTime      @default(now())
}

enum CertificateKind { WINNER PARTICIPATION }

model CertificateTemplate {
  id         String          @id @default(cuid())
  editionId  String
  edition    Edition         @relation(fields: [editionId], references: [id], onDelete: Cascade)
  kind       CertificateKind
  locale     String                       // "en" | "ta"
  name       String
  pageSize   String          @default("A4")
  orientation String         @default("landscape")
  backgroundUrl String?
  html       String                       // template with {{placeholders}}, see 15.3
  css        String?
  isDefault  Boolean         @default(false)
  certificates Certificate[]
}

model Certificate {
  id              String              @id @default(cuid())
  serial          String              @unique   // "2026-W-00012"
  verifyCode      String              @unique   // short random code printed + QR
  entryId         String
  entry           Entry               @relation(fields: [entryId], references: [id])
  participationId String?
  participation   Participation?      @relation(fields: [participationId], references: [id])
  templateId      String
  template        CertificateTemplate @relation(fields: [templateId], references: [id])
  kind            CertificateKind
  locale          String
  place           Int?
  printCount      Int                 @default(0)
  lastPrintedAt   DateTime?
  createdAt       DateTime            @default(now())
}

// ───────────── Audit ─────────────

model AuditLog {
  id          String   @id @default(cuid())
  at          DateTime @default(now())
  actorType   String                     // "user" | "judge" | "system"
  actorId     String?
  actorName   String?
  action      String                     // "entry.create", "marksheet.submit", "marksheet.unlock", ...
  entityType  String
  entityId    String
  editionId   String?
  before      Json?
  after       Json?
  reason      String?
  ip          String?

  @@index([entityType, entityId])
  @@index([editionId, at])
}

enum RankingMode { STANDARD DENSE }   // 1,1,3  vs  1,1,2
```

---

## 6. Business rules

Implement these in **pure, framework-free functions** in `src/domain/` with thorough unit tests. The UI and Server Actions call them.

### 6.1 Duplicate detection (Person)

- Normalize names: trim, collapse inner spaces, lowercase, remove punctuation.
- On create or import, look for existing people with:
  1. **Exact**: same normalized first + last name and same date of birth, then show a **strong warning** with a "Use this person" button.
  2. **Likely**: same date of birth and similar name (Levenshtein distance ≤ 2 on full name, or first/last swapped), or same phone and similar name, then show a **soft warning** listing candidates.
- Duplicates never block saving; a staff member decides. Provide an admin **Merge people** tool (moves entries to the kept person, audits the merge).

### 6.2 Index numbers

- Assigned when an entry is created, **unique per edition**, **never reused** (withdrawn entries keep theirs).
- Pattern is configurable per edition (`Edition.indexPattern`). Tokens: `{YYYY}`, `{YY}`, `{CAT}` (age category code), `{SEQ:n}` (zero-padded sequence, per edition or per category; make this a setting `sequenceScope: EDITION | CATEGORY`).
- Default: `{YY}-{CAT}-{SEQ:4}` producing `26-JR-0042`.
- Generate inside a transaction with a row lock (or a per-edition counter row) so two staff typing at once never get the same number.
- If an entry's category changes, keep the index number unless the admin chooses "Reissue index number" (audited).

### 6.3 Registration

- One entry per person per edition.
- Age category is chosen by staff (input). Optionally show a hint if the date of birth looks outside the category's description, but never block.
- Competitions offered are only those in the chosen category. At least one is required.
- On re-registration of an existing person, **pre-fill** school from their most recent entry and grade as "last grade + 1" when the grade is numeric. Both are editable.
- Registration can be edited until the competition's first round is seated. After that, adding or removing a participation requires organizer role and is audited.

### 6.4 Format, heats, and advancement

- After registration, the **Counts** screen shows participants per category and competition.
- For each competition, the organizer chooses a format:
  - **SINGLE**: one `Round` (`stage = SINGLE`).
  - **HEATS_FINAL**: the organizer chooses **either** the number of heats **or** the target heat size, plus **advance per heat** (can also be set per heat). The system proposes heats; the organizer can adjust.
- **Heat distribution algorithm** (`domain/heats.ts`):
  1. Sort participants by index number (deterministic) or shuffle with a stored seed (organizer's choice).
  2. Optionally **spread schools**: round-robin participants grouped by school so the same school is spread across heats.
  3. Fill heats as evenly as possible (sizes differ by at most 1).
  4. Organizer may drag participants between heats before seating.
- **Advancement** after all heats are locked:
  - From each heat, the top `advanceCount` by average advance.
  - **Ties at the cut-off are not broken**: everyone tied with the last advancing score also advances. The UI shows a clear notice ("Heat B: 4 advance instead of 3 because of a tie at 71.33").
  - Absent participants never advance.
  - Organizer reviews the proposed list and clicks **Confirm advancement**, which creates the final's seats. This is audited and can be redone until the final is seated.
- **The final is scored fresh.** Heat marks do not carry over.

### 6.5 Scoring

- A judge's **total** for a participant = sum of that judge's marks over all criteria of the round's scheme.
- Each mark must be `0 ≤ value ≤ maxMarks` and a multiple of `step`.
- A sheet can be submitted only when every **present** participant has a value for every criterion.
- Participant **score** for a round = **average of the judge totals** across **submitted** sheets.
- A round can be **locked** only when all assigned judges' sheets are submitted (organizer can lock with fewer judges, with a recorded reason, for example a judge falling ill).
- Store averages at full precision (`Decimal(8,4)`). Display with 2 decimals. Compare at full precision when ranking.

### 6.6 Ranking and ties

- Rank present participants by score, descending.
- **Ties are not broken**: equal scores share a place.
- `STANDARD` mode (default): 1, 1, 3, 4 ("two firsts, no second").
  `DENSE` mode (edition setting): 1, 1, 2, 3.
- **Winners** of a SINGLE round or FINAL are everyone whose place ≤ `winnerPlaces`. Ties can therefore produce more winners than `winnerPlaces`; the UI makes this visible before approval.

### 6.7 Locking and audit

- **Submitted sheets are locked.** Nobody can edit them in the UI.
- Only an **admin** can **unlock** a sheet, must enter a reason, and the unlock plus every subsequent change is recorded in `AuditLog` with before/after values.
- Unlocking a sheet in a round that already has a confirmed advancement or approved winners shows a warning and resets those downstream steps to "needs review".
- Every create/update/delete on Entry, Participation, Round, RoundSeat, MarkSheet, Mark (after first submit), Award, Certificate, and settings writes an audit row. Implement with a `withAudit()` helper used in Server Actions, not database triggers (keeps the database portable).

### 6.8 Winner approval and publishing

- When a SINGLE or FINAL round is locked, the admin sees the ranked list and the proposed winners.
- **Approve winners** creates `Award` rows and sets `Round.approvedAt`. Then results can be **published** (shown on the dashboard's public board and on the public results page if enabled).
- Approval can be revoked by an admin (audited) until certificates are printed; after printing, revoking warns that printed certificates exist.

### 6.9 Certificates

- **Winner certificate**: one per `Award` (per competition won).
- **Participation certificate**: one per participation that was present in at least one round (setting to include absentees).
- Each certificate is generated in the participant's chosen language. Default: English; allow choosing Tamil per entry (`Entry.certificateLocale`) or per batch.
- Each certificate has a **serial** and a **verification code** with a QR linking to `/verify/<code>`, which shows name, competition, place, and year.
- Printing increments `printCount`. Reprints are allowed and logged.

---

## 7. Workflows, end to end

Order of work in a typical year, with the screen used for each step.

1. **Set up the edition** (Admin/Organizer). Create Edition 2026 or **clone from last year** (copies categories, competitions, schemes, rooms, templates; not people or entries). Set index pattern, dates, venue, logo. → *Edition setup wizard*.
2. **Define categories and competitions**: add age categories, then the events inside each (name only). → *Age categories*, *Events*. The marking scheme is picked when rounds are planned; winner places (default 3) are settled before approving results.
3. **Build marking schemes**: criteria with max marks and step; live total shown. → *Marking schemes*.
4. **Add rooms** with capacities. → *Rooms*.
5. **Register participants**:
   - **Manual**: search existing person first (name, date of birth, phone, person code). Pick or create. Enter school, grade, category, competitions. Save and get the index number; "Save and add another" keeps the cursor in the search box. → *Register*.
   - **Bulk import**: upload `.xlsx`/`.csv`, map columns, preview with validation and duplicate matches, commit. Download the report. → *Import wizard*.
6. **Close registration and review counts** per category and competition. → *Counts & planning*.
7. **Decide formats**: single or heats + final; heat count or size; advance per heat. Generate heats, adjust by drag and drop. → *Round planner*.
8. **Seat and schedule**: assign rooms and times; check capacity; generate seat/speaking order. → *Seating*.
9. **Assign judges** to rounds (slots 1..n). Choose per round: paper or digital marking. → *Judges*.
10. **Print** attendance lists, door lists, and **mark sheets** (one per judge per round; header: edition, category, competition, round, room, judge slot; rows: seat, index number, name, a column per criterion with max marks, total, remarks). → *Print center*.
11. **Competition day**:
    - **Paper**: judges mark sheets; one data-entry person types them in a fast keyboard grid, then submits each sheet. → *Mark entry*.
    - **Digital**: organizer issues one-day codes; judges open the QR link or type the code at `/judge`, mark, review, submit. → *Judge app*.
    - Record attendance (present/absent) either way.
12. **Lock rounds; review results**. For heats: **confirm advancement**, then seat and mark the final. → *Results*.
13. **Approve winners** (Admin) and **publish**. Dashboard and public board update live. → *Results & approval*.
14. **Certificates**: choose kind, language, scope (competition / category / all), preview, generate PDF batches, print. Mark as printed. → *Certificates*.
15. **Archive** the edition. Next year, clone it.

---

## 8. Design system and UX

The app must feel **calm, premium, and obvious**. Think of a modern, well-crafted admin product: generous whitespace, clear hierarchy, soft depth, a single confident accent, and a touch of celebration (gold) around winners and certificates.

### 8.1 Principles

1. **One primary action per screen**, visually obvious (filled primary button, top right of the page header or bottom of a form).
2. **Show the next step.** Every workflow screen ends with a "Next: …" hint or button (for example after locking all heats: "Next: Confirm advancement").
3. **Status everywhere.** Use consistent status badges (Draft, Seated, Marking, Locked, Published) with the same colors in every list.
4. **Keyboard first for data entry.** Registration and mark entry must be fully usable with Tab, Enter, and arrow keys.
5. **Forgiving.** Confirm destructive actions, offer undo where safe (toast with Undo for 6 s), autosave drafts.
6. **Bilingual by design.** Tamil strings are ~30 to 50% longer; never truncate labels, let them wrap; test every screen in Tamil.

### 8.2 Color palette

Define as CSS variables (HSL) in `src/styles/globals.css` and map them into Tailwind/shadcn tokens. Provide light and dark themes (light is default; dark is nice to have).

| Token | Light | Dark | Use |
|---|---|---|---|
| `--background` | `#F7F7FB` | `#0E1020` | App background |
| `--surface` / `--card` | `#FFFFFF` | `#161A2E` | Cards, panels |
| `--foreground` | `#151833` | `#ECEEF8` | Main text |
| `--muted-foreground` | `#5E6382` | `#A3A8C3` | Secondary text |
| `--border` | `#E4E6F0` | `#272C47` | Borders, dividers |
| `--primary` (Indigo) | `#4338CA` | `#818CF8` | Primary buttons, links, focus |
| `--primary-foreground` | `#FFFFFF` | `#0E1020` | Text on primary |
| `--primary-soft` | `#EEF0FF` | `#23264A` | Selected rows, active nav bg |
| `--accent` (Gold) | `#C8912E` | `#E3B45C` | Winners, medals, certificate highlights |
| `--accent-soft` | `#FBF3E2` | `#3A2F1A` | Winner row background |
| `--success` | `#15803D` | `#4ADE80` | Locked, submitted, complete |
| `--warning` | `#B45309` | `#FBBF24` | Ties at cut-off, missing marks |
| `--danger` | `#B91C1C` | `#F87171` | Errors, destructive |
| `--info` | `#0369A1` | `#38BDF8` | Informational |

Medal colors for places: **1st** gold `#C8912E`, **2nd** silver `#8A94A6`, **3rd** bronze `#A0643B`.

Status badge mapping: Draft = neutral gray; Seated = info; Marking = primary; Locked = success; Published = gold.

All text/background pairs must meet **WCAG AA** (4.5:1 for body text). Check with a contrast tool when tweaking.

### 8.3 Typography

- **UI (English):** Inter (variable), via `next/font`.
- **UI (Tamil):** Noto Sans Tamil, loaded alongside Inter; use a font stack `Inter, "Noto Sans Tamil", system-ui, sans-serif` so mixed text renders well.
- **Numbers:** `font-variant-numeric: tabular-nums` in tables, scores, and index numbers.
- **Certificates:** Cormorant Garamond (English display), Noto Serif Tamil (Tamil), Inter for small print.
- Scale (rem): 0.75 caption · 0.875 small/body-dense · 1 body · 1.125 lead · 1.25 h4 · 1.5 h3 · 1.875 h2 · 2.25 h1 · 3 display (dashboard hero numbers).
- Line height 1.5 body, 1.2 headings; Tamil body line height 1.7.
- Weights: 400 body, 500 labels and buttons, 600 headings, 700 hero numbers.

### 8.4 Spacing, radius, elevation, motion

- 4 px base grid: 4, 8, 12, 16, 24, 32, 48, 64.
- Page padding 24 px (desktop), 16 px (mobile). Card padding 20 to 24 px. Gap between cards 24 px.
- Radius: 8 px inputs and buttons, 12 px cards, 16 px dialogs, full for pills and avatars.
- Shadows: `sm` for cards (`0 1px 2px rgb(16 24 40 / .06)`), `md` for popovers, `lg` for dialogs. Prefer borders + very soft shadow over heavy shadows.
- Motion: 150 to 200 ms ease-out for hovers and popovers; 250 ms for dialogs; respect `prefers-reduced-motion`. A short confetti burst (canvas-confetti) only when the admin approves winners.

### 8.5 Layout

- **App shell**: left **sidebar** (collapsible to icons, 264 px open), top **header** with edition switcher ("2026 ▾"), global search (`⌘K` / `Ctrl+K` command palette), language toggle (EN / தமிழ்), theme toggle, user menu.
- Sidebar groups: **Overview** (Dashboard, Live results) · **Setup** (Edition, Categories & competitions, Marking schemes, Rooms, Certificate templates) · **Registration** (Register, Entries, People, Import) · **Competition** (Counts & planning, Rounds, Seating, Judges, Print center, Mark entry) · **Results** (Results & approval, Certificates) · **Admin** (Users, Audit log, Settings). Items hidden by role.
- **Page header** pattern: breadcrumb, title, short description, primary action on the right, optional tabs underneath.
- **Responsive**: desktop first for staff (≥1280 px ideal, works at 1024 px); tablets get a collapsed sidebar; phones get a bottom sheet nav. The **judge app is mobile/tablet first**.

### 8.6 Components (shadcn/ui based)

Build these shared components in `src/components/`:

- `PageHeader`, `StatCard` (big number, label, delta, sparkline), `ProgressCard` (label, x / y, bar), `StatusBadge`, `MedalBadge` (1/2/3 with medal color), `EmptyState`, `ErrorState`, `DataTable` (TanStack wrapper with search, filters, column toggles, CSV/XLSX export), `PersonSearch` (combobox with duplicate hints), `ConfirmDialog` (with typed confirmation for dangerous actions), `ReasonDialog` (required reason, used for unlocks), `Stepper` (wizards), `KeyboardGrid` (mark entry), `LanguageToggle`, `EditionSwitcher`, `CommandPalette`, `PdfPreview`, `Countdown`.

### 8.7 Empty, loading, and error states

- **Empty states** always explain and offer the next action, with a simple line illustration (lucide icon in a soft circle). Example: Entries list empty: "No participants yet. Register the first participant or import a spreadsheet." [Register] [Import].
- **Loading**: skeletons that match the final layout (no spinners for whole pages). Buttons show an inline spinner and are disabled while pending. Use Next.js `loading.tsx` per route.
- **Errors**: inline field errors (red text under the field, `aria-describedby`), form-level summary at top for long forms, toast for background failures, `error.tsx` per route with "Try again" and a friendly message. Never show stack traces.
- **Optimistic UI** for mark entry cells and attendance toggles, with rollback on error.

### 8.8 Accessibility

- WCAG 2.2 AA. All interactive elements reachable by keyboard; visible focus ring (2 px primary + 2 px offset).
- Labels on every input; `lang="ta"` set on Tamil content so screen readers switch voice.
- Tables use proper `<th scope>`; status conveyed by text, not color alone.
- Hit targets ≥ 44 px in the judge app.
- Test with axe (Playwright `@axe-core/playwright`) on main screens.

---

## 9. Screens

Each screen lists its purpose, main content, and primary action.

### 9.1 Sign in
Centered card on a soft gradient background (indigo to violet, very subtle) with the event logo. Email, password, language toggle. "Judges: enter your code" link to `/judge`.

### 9.2 Dashboard (home)
The heart of the app. Auto-refreshes every 10 s.
- **Hero row (StatCards)**: Registered participants (with today's delta), Participations, Competitions, Judges active now.
- **Pipeline strip**: horizontal steps Registration → Planning → Marking → Results → Certificates, each with a progress ring and count (for example "Marking 18 / 24 rounds locked").
- **Live results panel** (large, right or full width): latest published results as elegant cards per competition: competition name, category, top places with medal badges, names and schools, scores. A "Recently locked, awaiting approval" list for admins.
- **Marking progress table**: rounds with status, room, judges submitted (2/3), time.
- **Registration chart**: entries per category (bar) and registrations over time (area).
- **Certificates status**: generated vs printed, per kind.
- **Alerts**: ties at cut-offs, rounds missing judges, rooms over capacity, possible duplicate people.

### 9.3 Live results board (public / kiosk)
Route `/board` (and `/results` when public results are enabled). Full-screen, large type, rotates through published competitions every 12 s, gold accents, event logo, English/Tamil toggle. Suitable for a TV at the venue. Read-only, no login if enabled in settings.

### 9.4 Edition setup wizard
Stepper: Basics (year, names EN/TA, dates, venue, logo) → Clone from previous (optional checklist) → Index numbers (pattern with live preview) → Ranking and certificates settings → Done.

### 9.5 Categories & competitions
Two pages. *Age categories*: a sortable, paged table with an age or age range. *Events*: pick an age category, then its events as cards (name, scheme, format, participant count).

### 9.6 Marking scheme builder
List of schemes; editor with criteria rows (name EN/TA, description, max, step), drag to reorder, live "Total: 100" badge, preview of how the paper sheet and judge screen will look. Warn when editing a scheme already used by a round that has marks (copy-on-write: create a new version instead).

### 9.7 People directory and person profile
Searchable table (name, person code, date of birth, phone, last year's school, years participated). Profile page: details, Tamil names, timeline of entries by year with category, competitions, results, awards, certificates. Actions: Register for current edition, Edit, Merge (admin).

### 9.8 Register participant
Fast single-page form:
1. **Find person** combobox (type a name, date of birth, phone, or person code). Shows matches with last year's info. "New person" if none.
2. **Person details** (prefilled if existing; editable).
3. **This year**: school (prefilled, with autocomplete from previous schools), grade (suggested), age category (segmented control), competitions (checkbox cards from the category), certificate language.
4. Sticky footer: **Save** / **Save and add another** (Ctrl+Enter). On save: success toast with the big index number and a "Print slip" link.
Duplicate warnings appear inline as amber callouts.

### 9.9 Entries list
DataTable filtered by category, competition, school, status, source. Bulk actions: export, print slips, withdraw. Row click opens a side sheet with details and edit.

### 9.10 Import wizard
Stepper: Upload (drag and drop, template download) → Map columns (auto-guess by header names in English and Tamil) → Validate and match (table with row status: New, Matched existing, Possible duplicate (choose), Error (fix inline)) → Confirm (summary counts) → Report (download XLSX). Runs in one transaction per batch of 200 rows; idempotent if re-run on the same file (hash).

### 9.11 Counts & planning
Matrix: rows = categories, columns = their competitions, cells = participant counts with color intensity. Click a cell to open the **Round planner** for that competition. Shows suggested format (based on a configurable threshold, default 25) but the organizer decides.

### 9.12 Round planner
For one competition: format choice, heat count or heat size, advance per heat, distribution options (by index, shuffle, spread schools). Generated heats shown as columns of participant chips; drag and drop between heats; per-heat size and school mix indicators. Primary: Save heats. Later the same screen shows advancement proposals and **Confirm advancement**, then the final.

### 9.13 Seating
Assign each round to a room and time; capacity bar per room; conflicts highlighted (same room, overlapping time). Seat order generation (by index, or random). Primary: Mark as seated.

### 9.14 Judges
Judge list for the edition; assign to rounds with slot numbers; per round choose Paper or Digital. **Access codes**: generate per judge with validity window (defaults to event day 06:00 to 23:59 local); shows the code once, large, plus a QR; print a judge card (name, code, QR, rounds, rooms). Revoke button.

### 9.15 Print center
Pick what to print (mark sheets, attendance lists, door lists, participant slips, judge cards) and scope (round, competition, category, all). Preview, then Download PDF. Mark sheets are A4 portrait, one per judge per round, with a header, a large readable table, and a footer for judge signature. An edition may import its own HTML design (Sheet design: download, import, reset); the marks table is always built by the app, and scripts and outside links are refused. Certificate templates start from a ready-made design (winner and participation, both languages) with on/off parts, own wording, colour, logo, background and HTML import.

### 9.16 Mark entry (from paper)
Choose round → judge sheet (slot). A **KeyboardGrid**: rows = participants in seat order (seat, index, name, attendance toggle), columns = criteria (with max), last column = total (auto). Typing moves right on Enter, down at row end; invalid values turn the cell red with a tooltip ("Max 40"). Autosaves each cell. Header shows progress ("23 / 25 rows complete"). Primary: **Submit sheet** (confirm dialog shows totals summary; after submit the grid becomes read-only with a lock icon). Optional "Second-person check" mode: a second user re-enters the totals only, and mismatches are highlighted.

### 9.17 Judge app (`/judge`)
Mobile-first, very simple, large touch targets, works in English or Tamil.
- **Enter code** screen (or opened via QR link that signs in directly).
- **My rounds**: cards with competition, category, round, room, time, progress.
- **Marking**: one participant at a time (big name, index number, seat), criteria as large number steppers or sliders with max and step, running total, notes field; Next/Previous; swipe on phones; also a compact table view on tablets.
- **Review**: table of all participants and totals, missing items highlighted. **Submit** with a clear confirmation ("After submitting you cannot change marks").
- Session ends when the code expires; drafts are saved server-side continuously.

### 9.18 Results & approval
Per competition: rounds with ranked tables (place, medal badge, index, name, school, each judge's total, average). Heats show who advances (ties highlighted). For SINGLE/FINAL: proposed winners in a gold-tinted panel and **Approve winners** (admin), then **Publish**. Export results to XLSX/PDF.

### 9.19 Certificates
Tabs: **Generate** (kind, language, scope, filter not-yet-printed) with a live preview of the first certificate; **Batches** (generated PDFs with counts, download, mark printed); **Templates** (edit HTML/CSS with placeholders, upload background, preview with sample data). Verification page `/verify/[code]` is public.

### 9.20 Users, Audit log, Settings
Users: invite/create, role, deactivate, reset password. Audit log: filterable timeline (actor, action, entity, date), diff view for before/after. Settings: edition settings, ranking mode, public results toggle, thresholds.

---

## 10. Build plan

Build in phases. **Each phase must end with: typecheck clean, lint clean, tests passing, the app running, and the acceptance criteria demonstrated.** Commit at the end of every task. Keep a `docs/PROGRESS.md` checklist updated.

### Phase 0: Foundations

Tasks:
1. Scaffold Next.js (App Router, TypeScript strict, `src/` dir, Tailwind), pnpm, ESLint, Prettier, path alias `@/`.
2. Install and init shadcn/ui; add the design tokens from section 8 to `globals.css`; set fonts (Inter + Noto Sans Tamil) with `next/font`.
3. Set up Prisma with the schema from section 5; first migration; Prisma client singleton in `src/lib/db.ts`.
4. Auth.js credentials login for staff, JWT session with `role`, middleware protecting `/(app)` routes, `can()` permission helper.
5. next-intl with `en` and `ta` message files, language toggle stored in a cookie and on the user.
6. App shell: sidebar, header, edition switcher (current edition stored in cookie), command palette skeleton, theme toggle.
7. Shared components: PageHeader, StatusBadge, EmptyState, ErrorState, DataTable, ConfirmDialog, ReasonDialog.
8. `withAudit()` helper and AuditLog writes.
9. Seed script (section 13) and `pnpm db:reset`.
10. Vitest and Playwright set up with one smoke test each. GitHub Actions CI (typecheck, lint, unit tests).

Acceptance:
- `pnpm dev` runs; you can sign in as the seeded admin; the shell renders in English and Tamil with Tamil text displaying correctly.
- An unauthenticated request to `/dashboard` redirects to `/login`.
- CI is green.

### Phase 1: Edition setup and configuration

Tasks:
1. Edition CRUD and setup wizard, including **clone from previous edition**.
2. Age categories CRUD with reorder.
3. Marking schemes and criteria builder with live total and copy-on-write versioning.
4. Events CRUD inside age categories (scheme optional until planning; winner places set at results; judges are assigned by hand).
5. Rooms CRUD.
6. Settings page (ranking mode, index pattern with live preview, public results toggle, format threshold).

Acceptance:
- An organizer can configure a full edition (3 categories, 2 to 4 competitions each, schemes, rooms) without touching code.
- Cloning 2025 into 2026 copies configuration only.
- Data-entry users cannot open setup pages (UI hidden **and** Server Action rejects).

### Phase 2: People and registration

Tasks:
1. Person search API (name, date of birth, phone, person code) with ranking of matches.
2. Duplicate detection (`domain/duplicates.ts`) with unit tests.
3. Register screen with prefill from last year, school autocomplete, grade suggestion, category and competition selection, Save and add another, keyboard shortcuts.
4. Index number generation (`domain/indexNumber.ts`) safe under concurrency (test with parallel inserts).
5. Entries list, entry side sheet, withdraw, edit (with audit).
6. People directory and person profile timeline; admin merge tool.
7. Import wizard (upload, map, validate, match, commit, report), plus a downloadable template `.xlsx` with English and Tamil headers.
8. Printable participant slip (index number, name, category, competitions).

Acceptance:
- Registering a returning participant takes under 30 seconds with prefilled school and suggested grade.
- Entering the same name + date of birth shows the duplicate warning.
- Importing a 500-row sample file finishes in under a minute, with a correct report, and re-importing the same file creates no duplicates.
- Two browsers registering at the same time never get the same index number.

### Phase 3: Planning, heats, seating, printing

Tasks:
1. Counts matrix with export.
2. Round planner: SINGLE or HEATS_FINAL; `domain/heats.ts` distribution (even sizes, shuffle with seed, spread schools) with tests; drag and drop between heats (dnd-kit).
3. Seating: rooms, times, capacity checks, conflict detection, seat order generation.
4. Judges: CRUD, assignments with slots, per-round mark source.
5. PDF pipeline (section 15) and print center: mark sheets, attendance lists, door lists, judge cards.

Acceptance:
- A competition with 103 participants split into 4 heats gives sizes 26, 26, 26, 25; "spread schools" visibly mixes schools.
- Mark sheet PDF shows category, competition, round, room, judge slot, participants in seat order, criteria with max marks, in English or Tamil, with correct Tamil rendering.

### Phase 4: Manual marking, locking, results

Tasks:
1. Mark entry KeyboardGrid with validation, autosave, attendance toggles, progress, submit and lock.
2. `domain/scoring.ts` (totals, averages) and `domain/ranking.ts` (STANDARD and DENSE, ties) with exhaustive tests.
3. Round lock rules; RoundResult computation on submit/lock.
4. Admin unlock with reason; audit with before/after diff; downstream "needs review" flags.
5. Results page per competition with ranked tables and per-judge totals.

Acceptance:
- Typing marks for 25 participants × 4 criteria with the keyboard only works smoothly and autosaves.
- A mark above max is rejected client and server side.
- Two participants with equal averages share a place; the next place follows the selected mode.
- Editing a submitted sheet is impossible without admin unlock; the audit log shows who changed what and why.

### Phase 5: Advancement, approval, dashboard, live results

Tasks:
1. `domain/advancement.ts` (top N per heat, ties at cut-off advance, absentees excluded) with tests.
2. Confirm advancement → create final round seats; final scored fresh.
3. Winner proposal and **Approve winners** (admin) → Awards; Publish; revoke with audit.
4. Dashboard (section 9.2) with live polling, charts, pipeline, alerts.
5. Live results board `/board` and optional public `/results`.

Acceptance:
- With advance 3 per heat and a tie for 3rd, 4 participants advance and the UI explains why.
- After approval and publish, the dashboard shows the new result within 10 seconds on another signed-in browser.
- The board runs full-screen and rotates competitions.

### Phase 6: Certificates

Tasks:
1. Certificate templates (winner/participation × EN/TA) with placeholders (section 15.3); a beautiful **sample design** (border ornament, logo, title, name in large display type, competition, category, place, date, signatures, serial, QR).
2. Generation by scope with preview; PDF batches of up to 50 certificates per file (zip for more); mark printed; reprint log.
3. Public verification page `/verify/[code]`.

Acceptance:
- Generating all winner certificates for one category produces correct PDFs with Tamil names in Tamil certificates.
- A 1,000 certificate run completes (in batches) without function timeouts.
- Scanning the QR opens the verification page with correct details.

### Phase 7: Judge interface (digital marking)

Tasks:
1. Access code generation (`crypto.randomInt`, 8 chars from an unambiguous alphabet like `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, displayed as `XXXX-XXXX`), hashed storage, validity window, revoke, QR link with separate token.
2. `/judge` sign-in (code or link), rate limited; judge session cookie (jose, httpOnly, SameSite=Lax, expires at `validUntil`).
3. My rounds, marking UI (one-at-a-time and table views), server-side draft autosave, review and submit.
4. Live judge progress on the dashboard and Judges screen.
5. Per round, enforce mark source: a DIGITAL round's sheets can be typed by staff only after an organizer switches it to PAPER (audited), for emergencies.

Acceptance:
- A judge on a phone can sign in with a code, mark 20 participants, submit, and cannot edit afterwards.
- An expired or revoked code is rejected; brute force is rate limited.
- Judges only see rounds assigned to them; they see names and index numbers.

### Phase 8: Polish, hardening, deployment

Tasks:
1. Full Tamil pass on every screen and PDF; fix overflows.
2. Accessibility pass with axe; keyboard pass.
3. Performance: database indexes, pagination, avoid N+1 queries (check Prisma logs).
4. Backups: document Neon point-in-time restore and add an admin "Export everything" (XLSX of all tables for the edition).
5. Production deploy to Vercel (section 17), create real admin, remove demo seed.
6. Write `docs/USER_GUIDE.md` (short, with screenshots) for organizers and data entry staff.

Acceptance:
- Playwright E2E for the full year flow passes against a preview deployment.
- Lighthouse accessibility ≥ 95 on main screens.

---

## 11. Repository structure

```
.
├── README.md                    # this file
├── CLAUDE.md                    # rules for Claude Code (section 20)
├── docs/
│   ├── PROGRESS.md              # phase checklist, updated as you go
│   ├── DECISIONS.md             # short log of design decisions
│   └── USER_GUIDE.md
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── public/
│   ├── fonts/                   # Inter, NotoSansTamil, NotoSerifTamil, CormorantGaramond (.woff2) for PDFs
│   └── images/                  # sample logo, certificate ornaments
├── messages/
│   ├── en.json
│   └── ta.json
├── src/
│   ├── app/
│   │   ├── (auth)/login/
│   │   ├── (app)/               # staff area, protected
│   │   │   ├── dashboard/
│   │   │   ├── setup/{edition,categories,schemes,rooms,templates}/
│   │   │   ├── registration/{register,entries,people,import}/
│   │   │   ├── competition/{planning,rounds/[id],seating,judges,print,marks/[roundId]}/
│   │   │   ├── results/[competitionId]/
│   │   │   ├── certificates/
│   │   │   └── admin/{users,audit,settings}/
│   │   ├── judge/               # judge app (code session)
│   │   ├── board/               # live results board
│   │   ├── results/             # public results (optional)
│   │   ├── verify/[code]/       # certificate verification
│   │   ├── print/               # HTML print views used by the PDF renderer
│   │   └── api/
│   │       ├── auth/[...nextauth]/
│   │       ├── pdf/route.ts     # HTML → PDF (Chromium)
│   │       └── export/route.ts  # XLSX exports
│   ├── components/
│   │   ├── ui/                  # shadcn generated
│   │   └── ...                  # shared app components (section 8.6)
│   ├── domain/                  # pure business logic + tests
│   │   ├── duplicates.ts
│   │   ├── indexNumber.ts
│   │   ├── heats.ts
│   │   ├── scoring.ts
│   │   ├── ranking.ts
│   │   ├── advancement.ts
│   │   └── certificates.ts
│   ├── server/                  # server-only: actions and queries per feature
│   │   ├── actions/
│   │   └── queries/
│   ├── lib/
│   │   ├── db.ts
│   │   ├── auth/{config.ts,permissions.ts,judgeSession.ts}
│   │   ├── audit.ts
│   │   ├── i18n/
│   │   ├── pdf/
│   │   ├── storage/             # interface + vercel-blob implementation
│   │   ├── rateLimit.ts
│   │   └── validation/          # zod schemas shared client/server
│   ├── styles/globals.css
│   └── middleware.ts
├── tests/
│   ├── e2e/                     # Playwright
│   └── fixtures/                # sample import files
├── .env.example
└── package.json
```

Rules: `src/domain` has **no** imports from Next.js, Prisma, or React. Server Actions live in `src/server/actions/*` and always: validate with zod → check `can()` → run in a transaction → write audit → `revalidatePath`.

---

## 12. Environment variables

Create `.env.example` with these and keep `.env` out of git.

| Variable | Example | Notes |
|---|---|---|
| `DATABASE_URL` | `postgresql://user:pass@host/db?sslmode=require` | Pooled connection (Neon pooler / Supabase pooler). |
| `DIRECT_URL` | `postgresql://user:pass@host/db?sslmode=require` | Direct connection, used by Prisma migrations. |
| `AUTH_SECRET` | output of `openssl rand -base64 32` | Auth.js secret. |
| `AUTH_URL` | `http://localhost:3000` | Not needed on Vercel (auto). |
| `APP_URL` | `http://localhost:3000` | Used for QR links and verification URLs. |
| `JUDGE_SESSION_SECRET` | random 32+ bytes | Signs judge cookies. |
| `CODE_PEPPER` | random 32+ bytes | Mixed into access code hashes. |
| `BLOB_READ_WRITE_TOKEN` | from Vercel Blob | File uploads. |
| `TZ_EVENT` | `Asia/Colombo` (or `Asia/Kolkata`) | Event time zone for code validity and printed dates. |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | | First admin created by the seed. |
| `CHROMIUM_EXECUTABLE_PATH` | (local only) path to Chrome | Local PDF rendering; on Vercel `@sparticuz/chromium` provides it. |

---

## 13. Database, migrations, and seed data

Scripts in `package.json`:

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "prisma generate && next build",
    "vercel-build": "prisma generate && prisma migrate deploy && next build",
    "start": "next start",
    "lint": "next lint",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:e2e": "playwright test",
    "db:migrate": "prisma migrate dev",
    "db:deploy": "prisma migrate deploy",
    "db:seed": "tsx prisma/seed.ts",
    "db:reset": "prisma migrate reset --force && pnpm db:seed",
    "db:studio": "prisma studio"
  },
  "prisma": { "seed": "tsx prisma/seed.ts" }
}
```

Local database: either a free Neon dev branch or Docker:

```bash
docker run --name cm-postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=competition -p 5432:5432 -d postgres:16
# DATABASE_URL=DIRECT_URL=postgresql://postgres:postgres@localhost:5432/competition
```

Migration rules:
- Every schema change is a named migration (`pnpm db:migrate --name add_certificate_locale`). Never edit an applied migration.
- No database-specific features beyond standard Postgres (no Neon or Supabase extensions), so the database stays portable.

**Seed data** (`prisma/seed.ts`, idempotent, realistic, bilingual):
- Users: admin, organizer, data-entry (passwords from env or printed to console in dev).
- Editions: **2025** (archived, with full results and awards, so "returning participant" and history can be tested) and **2026** (registration open).
- Age categories: Under 10 (`U10`), Junior (`JR`), Senior (`SR`), with Tamil names (for example கீழ்ப்பிரிவு, இளநிலை, மூத்தோர்).
- Competitions per category: Speech (பேச்சு), Essay (கட்டுரை), Recitation (ஒப்புவித்தல்); Senior also Debate (விவாதம்).
- Marking schemes, for example Speech: Content 40, Delivery 30, Language 20, Time management 10; Essay: Content 40, Structure 25, Language 25, Neatness 10.
- ~400 people with mixed English/Tamil names, ~60% registered in both years, various schools; one deliberate near-duplicate pair.
- 2026: one competition with ~100 participants (to test heats), others with 10 to 30.
- Rooms: Hall A (120), Hall B (80), Rooms 1 to 6 (30).
- Judges: 12 with assignments for 2025.
- Default certificate templates (4: winner/participation × EN/TA).

Also add `tests/fixtures/import-sample.xlsx` (and `.csv`) with 50 rows including errors and duplicates.

---

## 14. Internationalization (English and Tamil)

- Library: **next-intl**. Locales `en` (default) and `ta`. Store choice in a cookie and on `User.locale`; no locale prefix in URLs for the staff app; public pages accept `?lang=ta`.
- All UI text goes in `messages/en.json` and `messages/ta.json`, namespaced by feature (`dashboard.*`, `register.*`, ...). **No string literals in components.** Add a test that fails if keys differ between the two files.
- **Content data is bilingual** where it is shown to participants: names of editions, categories, competitions, criteria, and optional Tamil names of people. Show the Tamil field when the locale is `ta` and fall back to English when empty.
- Dates and numbers via `Intl` with the active locale (`ta-LK` or `ta-IN`, configurable). Scores always use Western digits.
- Fonts: Inter + Noto Sans Tamil in the UI; set `lang` attribute on `<html>` and on Tamil spans in mixed content.
- Tamil translations: Claude Code should produce a first draft for every key; mark them in a `docs/TRANSLATIONS.md` table for a native speaker to review before the event.

---

## 15. PDF generation

### 15.1 Approach

1. Every printable document is a normal **React page under `/print/...`** rendered on the server with print CSS (`@page { size: A4; margin: 12mm }`, `page-break-after`), using fonts loaded with `@font-face` from `/public/fonts`.
2. `POST /api/pdf` takes `{ kind, ids, locale }`, opens that print URL in headless Chromium (`puppeteer-core` + `@sparticuz/chromium` on Vercel; local Chrome in dev via `CHROMIUM_EXECUTABLE_PATH`), waits for `document.fonts.ready`, and returns `page.pdf({ printBackground: true, preferCSSPageSize: true })`.
3. The print route authenticates with a short-lived signed token passed by the PDF route (so Chromium does not need the user's cookie).
4. **Fallback**: every print page also has a "Print from browser" button (`window.print()`), so printing works even if the PDF function fails.

### 15.2 Important gotchas

- Chromium on Vercel has **no system fonts**. Tamil will show as boxes unless the Tamil fonts are loaded via `@font-face` and you wait for `document.fonts.ready`. Bundle `.woff2` files in `public/fonts`.
- Set the PDF route's `maxDuration` to 60 s (or more on your plan) and memory to 1,769 MB or higher in `vercel.json` / route config. Generate at most ~50 certificates per PDF; for larger runs, the client requests batches sequentially and shows a progress bar, then offers a zip.
- Keep the function size under Vercel's limit: `@sparticuz/chromium` is designed for this; do not install full `puppeteer`.

### 15.3 Certificate template placeholders

Templates are HTML + CSS with Mustache-style placeholders, rendered with a tiny safe renderer (escape all values):

`{{participant.fullName}}`, `{{participant.fullNameTa}}`, `{{participant.indexNumber}}`, `{{participant.school}}`, `{{participant.grade}}`, `{{competition.name}}`, `{{category.name}}`, `{{place}}`, `{{placeOrdinal}}` ("1st" / "முதலாம்"), `{{edition.name}}`, `{{edition.year}}`, `{{date}}`, `{{serial}}`, `{{verifyUrl}}`, `{{qrDataUrl}}`, `{{logoUrl}}`, `{{backgroundUrl}}`, `{{signatures}}`.

Different wording for **winner** and **participation** certificates, each in **English** and **Tamil**, is achieved through the four templates. The sample design: A4 landscape, ivory background, thin double border in gold with corner ornaments, logo top center, "Certificate of Achievement" / "Certificate of Participation" in Cormorant Garamond, the name large in indigo, a line of text with competition, category and place, date and two signature blocks at the bottom, serial and QR at the bottom right. When the real design arrives, upload it as a background image and adjust positions in the template.

---

## 16. Testing

- **Unit (Vitest)**, highest priority, in `src/domain/*.test.ts`:
  - ranking: no ties, two-way and three-way ties, all equal, STANDARD vs DENSE, absentees.
  - advancement: ties at cut-off, fewer participants than advance count, absentees.
  - scoring: averages with 1 to 5 judges, decimals, missing sheets.
  - heats: even sizes, seeded shuffle reproducible, school spreading.
  - duplicates: exact, swapped names, typos, phone match.
  - index numbers: pattern formatting and concurrency (integration test with a real DB).
- **Integration**: Server Actions against a test database (separate `DATABASE_URL` for tests; reset per run).
- **E2E (Playwright)**: login per role; register new and returning person; import file; plan heats; enter marks; lock; advance; final; approve; generate certificates; judge code flow on a mobile viewport; Tamil smoke test.
- **Accessibility**: `@axe-core/playwright` on dashboard, register, mark entry, judge marking.
- CI runs typecheck, lint, unit, and integration tests on every push; E2E on pull requests against a Vercel preview if available.

---

## 17. Deploying to Vercel

1. Push the repo to GitHub and **import it in Vercel** (Framework: Next.js).
2. In the Vercel project, **Storage → add Neon Postgres** (Marketplace). It injects connection variables; map them to `DATABASE_URL` (pooled) and `DIRECT_URL` (unpooled).
3. **Storage → add Blob**; this sets `BLOB_READ_WRITE_TOKEN`.
4. Add the other variables from section 12 for Production and Preview (use different secrets per environment).
5. Set the **Build Command** to `pnpm vercel-build` so migrations run before each production build.
6. Set the **function region** to the same region as the database (for example Singapore `sin1` with Neon `aws-ap-southeast-1`) for low latency from Sri Lanka / South India.
7. Configure the PDF route: in the route file `export const maxDuration = 60; export const runtime = "nodejs";` and memory in `vercel.json` if needed.
8. Deploy. Then run the production seed **only for the first admin** (`SEED_MODE=production pnpm db:seed` creates the admin and default templates, no demo data).
9. Use Neon **branches** for preview deployments (optional integration) so previews never touch production data.
10. Before the event day: verify backups / point-in-time restore, run the E2E suite against production with a test edition, and print a sample of each sheet and certificate.

---

## 18. Moving the database to Supabase later

Because we use plain Postgres via Prisma, the move is mechanical:

1. Create a Supabase project (same region as Vercel functions).
2. `pg_dump --no-owner --no-acl -Fc "$OLD_DIRECT_URL" > backup.dump`
3. `pg_restore --no-owner --no-acl -d "$SUPABASE_DIRECT_URL" backup.dump`
4. Set `DATABASE_URL` to Supabase's **pooled** connection string (transaction pooler, port 6543, add `?pgbouncer=true&connection_limit=1`) and `DIRECT_URL` to the **direct** connection (port 5432).
5. Run `prisma migrate status` to confirm the migration history matches.
6. Keep **Auth.js** (do not switch to Supabase Auth); keep files in Vercel Blob or implement the `storage` interface for Supabase Storage.
7. If Supabase Row Level Security is enabled on these tables, the app connects with a privileged role, so either keep RLS off for app tables or add policies; all authorization stays in the app's `can()` checks.

---

## 19. Security checklist

- Passwords hashed (argon2id); minimum length 10; admin can reset.
- Every Server Action and route checks the session and `can()`; never trust client-provided role or edition IDs without checking.
- Rate limit login and judge code entry (for example 10 attempts / 10 min per IP + per code prefix).
- Judge codes: random, hashed with pepper, time-boxed, revocable; judge cookie scoped to judge routes; judges can only read/write their own sheets for assigned rounds.
- All user content escaped in HTML templates (certificates included).
- Uploaded files: size limit (10 MB), type check, parsed server-side only.
- Security headers (CSP, frame-ancestors none except the board if embedded, Referrer-Policy).
- Audit log is append-only (no update/delete actions exposed).
- Personal data of minors: restrict exports to admin/organizer, no public display of date of birth, phone, or address; public results show name, school, place only (configurable).

---

## 20. Working with Claude Code

### 20.1 Suggested `CLAUDE.md`

Create this file at the repo root so Claude Code follows the rules every session:

```markdown
# CLAUDE.md

Project: Competition Manager. README.md is the full spec and the source of truth.

## How to work
- Build phase by phase as in README section 10. Before starting a phase, re-read that phase and the related sections.
- Keep docs/PROGRESS.md updated (tick tasks, note what is done). Log notable decisions in docs/DECISIONS.md.
- Commit after each task with a clear message. Run `pnpm typecheck && pnpm lint && pnpm test` before every commit.
- Ask me before changing the data model in ways that differ from README section 5, or before adding a new major dependency.

## Rules
- Nothing hard-coded: categories, competitions, criteria, marks, counts, certificate texts come from the database.
- Business logic lives in src/domain as pure functions with unit tests. No Next/Prisma/React imports there.
- Server Actions: zod validate → can() permission check → transaction → audit log → revalidate.
- No UI string literals: use next-intl messages; add every key to both messages/en.json and messages/ta.json.
- Follow the design system in README section 8 (tokens, components, states). Every list has empty, loading, and error states.
- Accessibility: keyboard reachable, labelled inputs, visible focus, AA contrast.
- Use plain Postgres features only (portable to Supabase).
- Never weaken locking/audit rules for convenience.

## Commands
pnpm dev | pnpm typecheck | pnpm lint | pnpm test | pnpm test:e2e | pnpm db:migrate | pnpm db:reset | pnpm db:studio
```

### 20.2 First prompt to paste into Claude Code

Open Claude Code in the empty repo that contains this README and paste:

```text
Read README.md completely. It is the full specification for the Competition Manager web app.

1. Create CLAUDE.md exactly as suggested in README section 20.1.
2. Create docs/PROGRESS.md with a checklist of every phase and task from README section 10, and docs/DECISIONS.md.
3. Then start Phase 0 (Foundations). Work through its tasks in order. After each task, run typecheck, lint, and tests, then commit.
4. At the end of Phase 0, show me how to run the app locally (including the database setup), list what you built, and demonstrate each acceptance criterion. Then stop and wait for me before starting Phase 1.

Use the latest stable versions of every library and check their current docs when APIs may have changed. If anything in the README is ambiguous, choose the option most consistent with the rest of the README, record it in docs/DECISIONS.md, and tell me.
```

### 20.3 Prompts for the following phases

After reviewing each phase, continue with:

```text
Phase N is approved. Start Phase N+1 from README section 10. Re-read the related sections first (data model, business rules, screens, design system). Work task by task, commit after each, keep docs/PROGRESS.md updated, and stop at the end of the phase to demonstrate the acceptance criteria.
```

Useful extra prompts:

- *Design review:* "Review every screen built so far against README section 8 and 9. List gaps in polish, states, spacing, and Tamil layout, then fix them."
- *Tamil pass:* "Switch to Tamil and go through every screen and PDF. Fix truncation, wrapping, missing keys, and font issues."
- *Pre-event check:* "Run the full E2E suite, generate one of every printable document in English and Tamil, and give me a pre-event checklist."

### 20.4 Tips

- Do one phase per Claude Code session if possible; start a fresh session with "Continue from docs/PROGRESS.md".
- Review the UI yourself after each phase and give concrete feedback ("the dashboard cards feel crowded, increase spacing and make the live results panel larger").
- Before the real event, do a **rehearsal** with last year's data: import it, run every step, and print samples.

---

## Open questions to confirm with organizers

These have sensible defaults in this spec, but should be confirmed:

1. Index number format (default `26-JR-0042`).
2. Ranking mode for ties: 1, 1, 3 (default) or 1, 1, 2. - decide by organizer
3. Do absent participants receive participation certificates? (default: no)
4. Certificate per competition or one per participant listing all competitions? (default: per competition)
5. Which grade format is used (numbers, "Grade 7", or local exam names)? - UKG, LKG , Grade 1,,,, Grade 8, like
6. Time zone of the event (default `Asia/Colombo`).
7. Should published results be visible publicly without login? (default: off) - yes 
