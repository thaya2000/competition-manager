# Read endpoints (Phase 1) — generated

Each function in `src/server/queries/*.ts` is what a page (or route) calls to read data. In the Rust API each becomes a `GET /api/<area>/...`
endpoint returning JSON (dates as ISO strings, decimals as strings or numbers, decide once and keep consistent).
**64 query functions.** Return types are as declared in the source (empty when inferred); read the function for the exact shape.
Regenerate with the script described in `docs/API_MAP.md` after code changes.

### `audit.ts` (3)

| Function | Args | Returns |
|---|---|---|
| `buildAuditWhere` | `f: AuditFilters` | `Prisma.AuditLogWhereInput` |
| `listAudit` | `f: AuditFilters` | `` |
| `auditEditions` | `` | `` |

### `certificates.ts` (6)

| Function | Args | Returns |
|---|---|---|
| `findCandidates` | `f: CandidateFilter` | `Promise<Candidate[]>` |
| `getScopeOptions` | `editionId: string` | `` |
| `listBatches` | `editionId: string` | `` |
| `listTemplates` | `editionId: string` | `` |
| `getTemplate` | `id: string, editionId: string` | `` |
| `getVerification` | `code: string` | `` |

### `dashboard.ts` (3)

| Function | Args | Returns |
|---|---|---|
| `publishedResults` | `editionId: string, opts: { limit: number; scores: boolean; order: "recent" / "program" },` | `Promise<ResultCard[]>` |
| `getBoardSnapshot` | `edition: EditionLike` | `Promise<BoardSnapshot>` |
| `getDashboardSnapshot` | `edition: Pick<EditionLike, "id" / "year" / "name" / "nameTa" / "publicResultsEnabled">, opts: { canApprove: boolean },` | `Promise<DashboardSnapshot>` |

### `entries.ts` (6)

| Function | Args | Returns |
|---|---|---|
| `parseEntryFilters` | `sp: Raw` | `EntryFilters` |
| `buildEntryWhere` | `editionId: string, f: EntryFilters` | `Prisma.EntryWhereInput` |
| `listEntries` | `editionId: string, f: EntryFilters` | `` |
| `entryFilterOptions` | `editionId: string` | `` |
| `exportEntries` | `editionId: string, f: EntryFilters` | `` |
| `getEntryDetail` | `entryId: string` | `` |

### `judge.ts` (4)

| Function | Args | Returns |
|---|---|---|
| `parseSheetNotes` | `raw: string / null` | `Record<string, string>` |
| `stringifySheetNotes` | `seats: Record<string, string>` | `` |
| `judgeRounds` | `judgeId: string, locale: string` | `Promise<JudgeRoundCard[]>` |
| `judgeMarkingData` | `judgeId: string, roundId: string, locale: string` | `Promise<JudgeMarkingData / null>` |

### `judges.ts` (3)

| Function | Args | Returns |
|---|---|---|
| `getJudgesData` | `editionId: string` | `` |
| `getJudgeProgress` | `editionId: string` | `` |
| `getJudgeCardData` | `editionId: string, judgeId: string` | `` |

### `marks.ts` (3)

| Function | Args | Returns |
|---|---|---|
| `listMarkableRounds` | `editionId: string, locale: string` | `Promise<MarkableRound[]>` |
| `getSheetData` | `roundId: string, slot: number / null, locale: string` | `Promise<SheetData / null>` |
| `rowTotal` | `marks: Record<string, number>` | `` |

### `people-search.ts` (4)

| Function | Args | Returns |
|---|---|---|
| `searchPeople` | `query: string, opts: { editionId?: string / null; limit?: number } = {},` | `Promise<PersonMatch[]>` |
| `getPersonMatch` | `id: string, editionId?: string / null` | `Promise<PersonMatch / null>` |
| `searchSchools` | `query: string, limit = 8` | `Promise<string[]>` |
| `duplicateCandidates` | `input: { firstName: string; lastName: string; dateOfBirth: string / null; phone?: string / null; }` | `` |

### `people.ts` (6)

| Function | Args | Returns |
|---|---|---|
| `personWhere` | `q: string` | `Prisma.PersonWhereInput` |
| `listPeople` | `q: string, page: number` | `` |
| `getPersonProfile` | `id: string` | `` |
| `searchPeopleBasic` | `q: string, limit = 8` | `` |
| `previewMerge` | `keepId: string, removeId: string` | `` |
| `personBrief` | `id: string` | `` |

### `planning.ts` (8)

| Function | Args | Returns |
|---|---|---|
| `planLockState` | `rounds: readonly { status: string }[]` | `PlanLock` |
| `suggestFormat` | `count: number, threshold: number` | `Format` |
| `getCountsMatrix` | `edition: { id: string; formatThreshold: number }, locale: string` | `Promise<CountsMatrix>` |
| `getPlannerData` | `competitionId: string, locale: string` | `Promise<PlannerData / null>` |
| `personName` | `p: { firstName: string; lastName: string; firstNameTa: string / null; lastNameTa: string / null }, locale: string,` | `` |
| `loadHeatBlocks` | `client: Client, competitionId: string, locale = "en"` | `Promise<HeatBlock[]>` |
| `heatsAllLocked` | `heats: readonly { status: string }[]` | `boolean` |
| `getRoundRows` | `editionId: string, locale: string` | `Promise<RoundRow[]>` |

### `print.ts` (4)

| Function | Args | Returns |
|---|---|---|
| `personName` | `locale: string, p: { firstName: string; lastName: string; firstNameTa: string / null; lastNameTa: string / null }` | `` |
| `getPrintRounds` | `editionId: string, scope: PrintScope, id: string / undefined, locale: PrintLocale` | `` |
| `getPrintSlips` | `editionId: string, scope: PrintScope, id: string / undefined, locale: PrintLocale` | `` |
| `getPrintOptions` | `editionId: string, locale: PrintLocale` | `` |

### `results.ts` (2)

| Function | Args | Returns |
|---|---|---|
| `listResultCompetitions` | `editionId: string, locale: string` | `Promise<ResultCompetition[]>` |
| `getCompetitionResults` | `competitionId: string, locale: string` | `Promise<CompetitionResults / null>` |

### `schemes.ts` (3)

| Function | Args | Returns |
|---|---|---|
| `schemeUsage` | `c: Client, schemeId: string` | `` |
| `listSchemes` | `editionId: string` | `Promise<SchemeListItem[]>` |
| `getScheme` | `id: string` | `Promise<SchemeDetail / null>` |

### `seating.ts` (1)

| Function | Args | Returns |
|---|---|---|
| `getSeatingData` | `editionId: string` | `Promise<` |

### `setup.ts` (7)

| Function | Args | Returns |
|---|---|---|
| `listEditions` | `` | `` |
| `getEdition` | `id: string` | `` |
| `getCategoryTree` | `editionId: string` | `` |
| `listSchemeOptions` | `editionId: string` | `` |
| `listRooms` | `editionId: string` | `` |
| `listCloneSources` | `excludeId?: string` | `` |
| `requireSetupUser` | `` | `` |

### `users.ts` (1)

| Function | Args | Returns |
|---|---|---|
| `listUsers` | `` | `Promise<UserRow[]>` |
