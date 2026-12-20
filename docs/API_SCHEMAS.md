# Request schemas (Phase 1) — generated copy of the zod validation

These are the exact validation rules the Rust API must enforce (port each zod schema to a Rust struct with `serde` + `validator`,
same limits, same trimming, same error keys like `dateOrder` so the existing translated messages keep working).
Regenerate after code changes.

## `src/components/setup/schemas.ts`

```ts
import { z } from "zod";
import { validateIndexPattern } from "@/domain";

const optText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() || null : v ?? null), z.string().max(max).nullable());
const optDate = z.preprocess(
  (v) => (typeof v === "string" && v ? new Date(`${v}T00:00:00.000Z`) : null),
  z.date().nullable(),
);

export const editionBasicsSchema = z
  .object({
    year: z.coerce.number().int().min(2000).max(2100),
    name: z.string().trim().min(1).max(120),
    nameTa: optText(120),
    startDate: optDate,
    endDate: optDate,
    venue: optText(200),
  })
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, { path: ["endDate"], message: "dateOrder" });

export const settingsSchema = z.object({
  indexPattern: z
    .string()
    .trim()
    .max(80)
    .refine((v) => validateIndexPattern(v).length === 0, "pattern"),
  sequenceScope: z.enum(["EDITION", "CATEGORY"]),
  rankingMode: z.enum(["STANDARD", "DENSE"]),
  formatThreshold: z.coerce.number().int().min(1).max(10000),
  participationCertsForAbsent: z.boolean(),
  publicResultsEnabled: z.boolean(),
});

const code = z.string().trim().min(1).max(12).regex(/^[A-Za-z0-9_-]+$/, "code").transform((v) => v.toUpperCase());

export const categorySchema = z.object({
  code,
  name: z.string().trim().min(1).max(120),
  nameTa: optText(120),
  description: optText(300),
});

export const competitionSchema = z.object({
  code,
  name: z.string().trim().min(1).max(120),
  nameTa: optText(120),
  description: optText(300),
  markingSchemeId: z.string().min(1),
  winnerPlaces: z.coerce.number().int().min(1).max(10),
  defaultJudges: z.coerce.number().int().min(1).max(15),
});

export const roomSchema = z.object({
  name: z.string().trim().min(1).max(80),
  building: optText(80),
  capacity: z.coerce.number().int().min(1).max(10000),
  notes: optText(300),
});

export const cloneOptionsSchema = z.object({
  categories: z.boolean(),
  schemes: z.boolean(),
  competitions: z.boolean(),
  rooms: z.boolean(),
  templates: z.boolean(),
});
export type CloneOptions = z.infer<typeof cloneOptionsSchema>;

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Error codes the UI translates under setup.errors.<code>. */
const KNOWN = new Set(["dateOrder", "pattern", "code"]);

export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of err.issues) {
    const k = String(i.path[0] ?? "_");
    if (!out[k]) out[k] = KNOWN.has(i.message) ? i.message : "invalid";
  }
  return out;
}
```

## `src/components/register/schema.ts`

```ts
import { z } from "zod";

const optionalText = (max: number) =>
  z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && d.getTime() <= Date.now();
  });

export const personInputSchema = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  firstNameTa: optionalText(100),
  lastNameTa: optionalText(100),
  dateOfBirth: isoDate,
  phone: optionalText(30),
  guardianName: optionalText(150),
  guardianPhone: optionalText(30),
  address: optionalText(300),
});

export const registrationInputSchema = z.object({
  personId: z.string().min(1).optional(),
  person: personInputSchema,
  school: z.string().trim().min(1).max(200),
  grade: z.string().trim().min(1).max(50),
  ageCategoryId: z.string().min(1),
  competitionIds: z.array(z.string().min(1)).min(1).max(50),
  certificateLocale: z.enum(["en", "ta"]).default("en"),
  notes: optionalText(500),
});

export type PersonInput = z.infer<typeof personInputSchema>;
export type RegistrationInput = z.input<typeof registrationInputSchema>;
export type ParsedRegistration = z.output<typeof registrationInputSchema>;
```

# Schemas defined inline in action/lib files

### `src/lib/auth/config.ts`

```ts
const credentialsSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
```

### `src/server/actions/advancement.ts`

```ts
const schema = z.object({ competitionId: z.string().min(1) });
```

### `src/server/actions/certificates.ts`

```ts
const scopeSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("all") }),
  z.object({ type: z.literal("category"), id: z.string().min(1) }),
  z.object({ type: z.literal("competition"), id: z.string().min(1) }),
]);
```

### `src/server/actions/certificates.ts`

```ts
const genSchema = z.object({
  kind: z.enum(["WINNER", "PARTICIPATION"]),
  language: z.enum(["entry", "en", "ta"]),
  scope: scopeSchema,
  onlyUnprinted: z.boolean(),
});
```

### `src/server/actions/certificates.ts`

```ts
const templateSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  html: z.string().min(1).max(100_000),
  css: z.string().max(100_000),
  backgroundUrl: z.string().max(2000).nullable(),
});
```

### `src/server/actions/entries.ts`

```ts
const updateSchema = z.object({
  entryId: z.string().min(1),
  school: z.string().trim().min(1).max(200),
  grade: z.string().trim().min(1).max(20),
  ageCategoryId: z.string().min(1),
  competitionIds: z.array(z.string().min(1)).min(1),
  certificateLocale: z.enum(["en", "ta"]),
  notes: z.string().trim().max(1000).optional(),
  reason: z.string().trim().max(500).optional(),
});
```

### `src/server/actions/entries.ts`

```ts
const statusSchema = z.object({
  entryIds: z.array(z.string().min(1)).min(1).max(500),
  status: z.enum(["REGISTERED", "WITHDRAWN"]),
  reason: z.string().trim().max(500).optional(),
});
```

### `src/server/actions/entries.ts`

```ts
const reissueSchema = z.object({ entryId: z.string().min(1), reason: z.string().trim().min(3).max(500) });
```

### `src/server/actions/import.ts`

```ts
const validateSchema = z.object({
  rows: z.array(z.object({ index, raw: rawRow })).min(1).max(CHUNK_SIZE),
});
```

### `src/server/actions/import.ts`

```ts
const startSchema = z.object({
  fileName: z.string().min(1).max(255),
  fileHash: z.string().regex(/^[0-9a-f]{64}$/),
  rowCount: z.number().int().min(1).max(20_000),
});
```

### `src/server/actions/import.ts`

```ts
const chunkSchema = z.object({
  batchId: z.string().min(1),
  rows: z.array(z.object({ index, raw: rawRow, decision })).min(1).max(CHUNK_SIZE),
  knownPersons: z.record(z.string(), z.string()).default({}),
});
```

### `src/server/actions/judge.ts`

```ts
const changeSchema = z.object({
  seatId: z.string().min(1).max(40),
  criterionId: z.string().min(1).max(40).optional(),
  value: z.number().finite().nullable().optional(),
  attendance: z.enum(["PRESENT", "ABSENT"]).optional(),
  note: z.string().max(1000).optional(),
});
```

### `src/server/actions/judge.ts`

```ts
const saveSchema = z.object({ roundId: z.string().min(1).max(40), changes: z.array(changeSchema).min(1).max(300) });
```

### `src/server/actions/judges.ts`

```ts
const judgeSchema = z.object({
  name: z.string().trim().min(1).max(120),
  title: z.string().trim().max(60).optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  email: z.string().trim().max(120).email().optional().or(z.literal("")),
});
```

### `src/server/actions/judges.ts`

```ts
const assignSchema = z.object({ judgeId: z.string().min(1), roundId: z.string().min(1), slot: z.number().int().min(1).max(99).optional() });
```

### `src/server/actions/judges.ts`

```ts
const sourceSchema = z.object({ roundId: z.string().min(1), source: z.enum(["PAPER", "DIGITAL"]), reason: z.string().trim().max(500).optional() });
```

### `src/server/actions/judges.ts`

```ts
const codeSchema = z.object({
  judgeId: z.string().min(1),
  /** Wall-clock "YYYY-MM-DDTHH:mm" in the event time zone. */
  validFrom: localDateTime,
  validUntil: localDateTime,
});
```

### `src/server/actions/marks.ts`

```ts
const saveSchema = z.object({
  roundId: id, judgeId: id, seatId: id, criterionId: id,
  value: z.number().finite().nullable(),
});
```

### `src/server/actions/marks.ts`

```ts
const attendanceSchema = z.object({ roundId: id, seatId: id, attendance: z.enum(["PRESENT", "ABSENT", "UNKNOWN"]) });
```

### `src/server/actions/marks.ts`

```ts
const submitSchema = z.object({ roundId: id, judgeId: id });
```

### `src/server/actions/marks.ts`

```ts
const lockSchema = z.object({ roundId: id, reason: z.string().trim().max(500).optional() });
```

### `src/server/actions/marks.ts`

```ts
const unlockSchema = z.object({ roundId: id, judgeId: id, reason: z.string().trim().min(3).max(500) });
```

### `src/server/actions/marks.ts`

```ts
const paperSchema = z.object({ roundId: id, reason: z.string().trim().min(3).max(500) });
```

### `src/server/actions/people.ts`

```ts
const personSchema = z.object({
  id: z.string().min(1),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  firstNameTa: opt,
  lastNameTa: opt,
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  phone: opt,
  email: opt,
  address: opt,
  guardianName: opt,
  guardianPhone: opt,
  notes: opt,
});
```

### `src/server/actions/people.ts`

```ts
const mergeSchema = z.object({ keepId: z.string().min(1), removeId: z.string().min(1) });
```

### `src/server/actions/planning.ts`

```ts
const schema = z.object({
  competitionId: z.string().min(1),
  format: z.enum(["SINGLE", "HEATS_FINAL"]),
  advancePerHeat: z.number().int().min(1).max(100).nullable(),
  /** per-heat override, aligned with `heats`; null = use advancePerHeat */
  heatAdvance: z.array(z.number().int().min(1).max(100).nullable()).optional(),
  heats: z.array(z.array(z.string().min(1))).min(1).max(60),
  reason: z.string().trim().max(300).optional(),
  options: z.record(z.string(), z.unknown()).optional(),
});
```

### `src/server/actions/results.ts`

```ts
const idSchema = z.object({ roundId: z.string().min(1).max(40) });
```

### `src/server/actions/results.ts`

```ts
const revokeSchema = z.object({
  roundId: z.string().min(1).max(40),
  reason: z.string().trim().min(3).max(500),
  /** Set after the UI warned that printed certificates exist. */
  acknowledgePrinted: z.boolean().optional(),
});
```

### `src/server/actions/rounds.ts`

```ts
const schema = z.object({ competitionId: z.string().min(1), reason: z.string().trim().max(300).optional() });
```

### `src/server/actions/seating.ts`

```ts
const scheduleSchema = z.object({
  roundId: z.string().min(1),
  roomId: z.string().min(1).nullable(),
  /** Wall-clock "YYYY-MM-DDTHH:mm" in the event time zone. */
  scheduledAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).nullable(),
  durationMinutes: z.number().int().min(5).max(1440).optional(),
});
```

### `src/server/actions/seating.ts`

```ts
const orderSchema = z.object({ roundId: z.string().min(1), mode: z.enum(["INDEX", "RANDOM"]), seed: z.number().int().min(0).max(2_147_483_647).optional() });
```

### `src/server/actions/seating.ts`

```ts
const seatedSchema = z.object({ roundIds: z.array(z.string().min(1)).min(1).max(500) });
```

### `src/server/actions/users.ts`

```ts
const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(200),
  role,
  locale,
  password,
});
```
