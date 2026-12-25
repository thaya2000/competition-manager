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
  email: z.union([z.literal(""), z.email().max(200)]).optional(),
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
