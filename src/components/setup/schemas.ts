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
    memorialText: optText(300),
    memorialTextTa: optText(300),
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
