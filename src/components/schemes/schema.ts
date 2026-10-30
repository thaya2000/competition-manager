import { z } from "zod";

/** Pure helpers + validation shared by the editor (client) and the Server Actions. Messages are i18n codes under schemes.errors. */
const cents = (n: number) => Math.round(n * 100);
const twoDp = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

export function schemeTotal(criteria: readonly { maxMarks: number }[]): number {
  return criteria.reduce((a, c) => a + cents(Number.isFinite(c.maxMarks) ? c.maxMarks : 0), 0) / 100;
}

export const criterionSchema = z
  .object({
    id: z.string().optional(),
    name: z.string().trim().min(1, "nameRequired").max(120, "tooLong"),
    nameTa: z.string().trim().max(120, "tooLong").default(""),
    description: z.string().trim().max(500, "tooLong").default(""),
    maxMarks: z.number({ message: "maxInvalid" }).gt(0, "maxInvalid").max(1000, "maxInvalid").refine(twoDp, "maxInvalid"),
    step: z.number({ message: "stepInvalid" }).gt(0, "stepInvalid").max(99, "stepInvalid").refine(twoDp, "stepInvalid"),
  })
  .superRefine((c, ctx) => {
    if (c.step > c.maxMarks) ctx.addIssue({ code: "custom", path: ["step"], message: "stepTooBig" });
    else if (cents(c.maxMarks) % cents(c.step) !== 0) ctx.addIssue({ code: "custom", path: ["step"], message: "stepNotDivisor" });
  });

export const schemeInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1, "nameRequired").max(120, "tooLong"),
  nameTa: z.string().trim().max(120, "tooLong").default(""),
  criteria: z.array(criterionSchema).min(1, "criteriaRequired").max(30, "tooMany"),
  confirmCopy: z.boolean().default(false),
});
export type SchemeInput = z.input<typeof schemeInputSchema>;

/** Flatten a ZodError into { "criteria.0.maxMarks": "maxInvalid", "name": "nameRequired" }. */
export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of err.issues) {
    const k = i.path.join(".");
    if (!(k in out)) out[k] = i.message;
  }
  return out;
}

export type SchemeUsage = {
  competitions: number;
  /** Competitions/rounds using this scheme that already have marks or mark sheets. */
  lockedCompetitions: number;
  lockedRounds: number;
};

export const isLocked = (u: SchemeUsage) => u.lockedCompetitions > 0 || u.lockedRounds > 0;
