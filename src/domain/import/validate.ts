import { parseDate, todayIso } from "./dates";
import { resolveCategory, resolveCompetitions, splitCompetitions, type CategoryRef, type CompetitionRef } from "./resolve";
import type { NormalizedRow, RawRow, RowIssue } from "./types";

export interface ValidationContext {
  categories: CategoryRef[];
  competitions: CompetitionRef[];
  /** ISO date used for the "born in the future" check */
  today?: string;
}

const clean = (s: string) => s.trim().replace(/\s+/g, " ");

export function validatePhone(p: string): boolean {
  if (!/^[+\d\s().-]+$/.test(p)) return false;
  const digits = p.replace(/\D/g, "");
  return digits.length >= 9 && digits.length <= 15;
}

export function validateRow(raw: RawRow, ctx: ValidationContext): { values: NormalizedRow | null; issues: RowIssue[] } {
  const issues: RowIssue[] = [];
  const firstName = clean(raw.firstName);
  const lastName = clean(raw.lastName);
  if (!firstName) issues.push({ field: "firstName", code: "required" });
  if (!lastName) issues.push({ field: "lastName", code: "required" });

  let dateOfBirth = "";
  if (!raw.dateOfBirth.trim()) issues.push({ field: "dateOfBirth", code: "required" });
  else {
    const d = parseDate(raw.dateOfBirth);
    if (!d.ok) issues.push({ field: "dateOfBirth", code: "invalidDate", value: raw.dateOfBirth });
    else if (d.iso > (ctx.today ?? todayIso())) issues.push({ field: "dateOfBirth", code: "futureDate", value: raw.dateOfBirth });
    else dateOfBirth = d.iso;
  }

  const school = clean(raw.school);
  const grade = clean(raw.grade);
  if (!school) issues.push({ field: "school", code: "required" });
  if (!grade) issues.push({ field: "grade", code: "required" });

  let category: CategoryRef | null = null;
  if (!raw.category.trim()) issues.push({ field: "category", code: "required" });
  else {
    category = resolveCategory(raw.category, ctx.categories);
    if (!category) issues.push({ field: "category", code: "unknownCategory", value: raw.category.trim() });
  }

  let competitionIds: string[] = [];
  if (splitCompetitions(raw.competitions).length === 0) issues.push({ field: "competitions", code: "required" });
  else if (category) {
    const r = resolveCompetitions(raw.competitions, category.id, ctx.competitions);
    competitionIds = r.ids;
    for (const u of r.unknown) issues.push({ field: "competitions", code: "unknownCompetition", value: u });
  }

  const phone = raw.phone.trim();
  if (phone && !validatePhone(phone)) issues.push({ field: "phone", code: "invalidPhone", value: phone });
  const guardianPhone = raw.guardianPhone.trim();
  if (guardianPhone && !validatePhone(guardianPhone)) issues.push({ field: "guardianPhone", code: "invalidPhone", value: guardianPhone });
  const email = raw.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) issues.push({ field: "email", code: "invalidEmail", value: email });

  if (issues.length > 0 || !category) return { values: null, issues };
  return {
    values: {
      firstName,
      lastName,
      firstNameTa: clean(raw.firstNameTa),
      lastNameTa: clean(raw.lastNameTa),
      dateOfBirth,
      school,
      grade,
      categoryId: category.id,
      categoryCode: category.code,
      competitionIds,
      phone,
      guardianName: clean(raw.guardianName),
      guardianPhone,
      email,
      address: clean(raw.address),
    },
    issues,
  };
}
