import { describe, expect, it } from "vitest";
import {
  emptyRaw,
  guessMapping,
  markInFileDuplicates,
  matchPeople,
  parseDate,
  reconcileDecisions,
  summarizeImport,
  resolveCategory,
  resolveCompetitions,
  statusFromCandidates,
  validateRow,
  type CategoryRef,
  type CompetitionRef,
  type ImportRowResult,
  type RawRow,
} from "./index";

const categories: CategoryRef[] = [
  { id: "c1", code: "JR", name: "Junior", nameTa: "இளையோர்" },
  { id: "c2", code: "SR", name: "Senior", nameTa: null },
];
const competitions: CompetitionRef[] = [
  { id: "p1", ageCategoryId: "c1", code: "SPEECH", name: "Speech", nameTa: "பேச்சு" },
  { id: "p2", ageCategoryId: "c1", code: "ESSAY", name: "Essay Writing", nameTa: null },
  { id: "p3", ageCategoryId: "c2", code: "DEBATE", name: "Debate", nameTa: null },
];
const ctx = { categories, competitions, today: "2026-06-01" };

const raw = (o: Partial<RawRow>): RawRow => ({
  ...emptyRaw(),
  firstName: "Arun",
  lastName: "S",
  school: "Hindu College",
  grade: "Grade 6",
  dateOfBirth: "2014-03-12",
  category: "JR",
  competitions: "SPEECH",
  ...o,
});

describe("guessMapping", () => {
  it("maps English headers", () => {
    const m = guessMapping(["First Name", "Surname", "DOB", "School", "Grade", "Age Category", "Competitions", "Mobile", "Parent Name"]);
    expect(m).toMatchObject({ firstName: 0, lastName: 1, dateOfBirth: 2, school: 3, grade: 4, category: 5, competitions: 6, phone: 7, guardianName: 8 });
  });
  it("maps Tamil headers", () => {
    const m = guessMapping(["முதல் பெயர்", "குடும்பப் பெயர்", "பிறந்த திகதி", "பாடசாலை", "வகுப்பு", "பிரிவு", "போட்டிகள்", "தொலைபேசி", "பெற்றோர்"]);
    expect(m).toMatchObject({ firstName: 0, lastName: 1, dateOfBirth: 2, school: 3, grade: 4, category: 5, competitions: 6, phone: 7, guardianName: 8 });
  });
  it("maps the fixture header row, keeping Tamil name columns separate", () => {
    const h = "firstName,lastName,firstNameTa,lastNameTa,dateOfBirth,school,grade,category,competitions,phone,guardianName".split(",");
    const m = guessMapping(h);
    expect(m).toMatchObject({ firstName: 0, lastName: 1, firstNameTa: 2, lastNameTa: 3, dateOfBirth: 4, competitions: 8, guardianName: 10 });
  });
  it("handles bilingual template headers (newline separated)", () => {
    const m = guessMapping(["First name\nமுதல் பெயர்", "First name (Tamil)\nமுதல் பெயர் (தமிழ்)", "Last name\nகடைசி பெயர்"]);
    expect(m.firstName).toBe(0);
    expect(m.firstNameTa).toBe(1);
    expect(m.lastName).toBe(2);
  });
  it("leaves unknown columns unmapped and uses a column once", () => {
    const m = guessMapping(["Shoe size", "Phone"]);
    expect(m.phone).toBe(1);
    expect(m.guardianPhone).toBeNull();
    expect(Object.values(m).filter((v) => v === 0)).toHaveLength(0);
  });
});

describe("parseDate", () => {
  it("parses ISO and dd/mm/yyyy", () => {
    expect(parseDate("2014-03-12")).toEqual({ ok: true, iso: "2014-03-12" });
    expect(parseDate("15/04/2014")).toEqual({ ok: true, iso: "2014-04-15" });
    expect(parseDate("5-4-2014")).toEqual({ ok: true, iso: "2014-04-05" });
    expect(parseDate("2014-03-12T00:00:00.000Z")).toEqual({ ok: true, iso: "2014-03-12" });
  });
  it("parses Excel serials", () => {
    expect(parseDate("41710")).toEqual({ ok: true, iso: "2014-03-12" });
  });
  it("rejects impossible dates", () => {
    expect(parseDate("2014-02-30").ok).toBe(false);
    expect(parseDate("31/04/2014").ok).toBe(false);
    expect(parseDate("13/13/2014").ok).toBe(false);
    expect(parseDate("tomorrow").ok).toBe(false);
    expect(parseDate("").ok).toBe(false);
  });
  it("accepts leap day only in leap years", () => {
    expect(parseDate("29/02/2012").ok).toBe(true);
    expect(parseDate("29/02/2013").ok).toBe(false);
  });
});

describe("resolveCategory / resolveCompetitions", () => {
  it("resolves by code, English name and Tamil name", () => {
    expect(resolveCategory("jr", categories)?.id).toBe("c1");
    expect(resolveCategory(" Senior ", categories)?.id).toBe("c2");
    expect(resolveCategory("இளையோர்", categories)?.id).toBe("c1");
    expect(resolveCategory("XX", categories)).toBeNull();
  });
  it("resolves several competitions within the category only", () => {
    expect(resolveCompetitions("SPEECH; essay writing, பேச்சு", "c1", competitions)).toEqual({ ids: ["p1", "p2"], unknown: [] });
    expect(resolveCompetitions("DEBATE", "c1", competitions)).toEqual({ ids: [], unknown: ["DEBATE"] });
  });
});

describe("validateRow", () => {
  it("accepts a good row and normalises it", () => {
    const r = validateRow(raw({ firstName: "  Arun ", phone: "077 123 4567" }), ctx);
    expect(r.issues).toEqual([]);
    expect(r.values).toMatchObject({ firstName: "Arun", categoryId: "c1", competitionIds: ["p1"], dateOfBirth: "2014-03-12" });
  });
  it("reports each problem against its field", () => {
    const r = validateRow(
      raw({ firstName: "", dateOfBirth: "2014-02-30", category: "XX", phone: "not-a-phone" }),
      ctx,
    );
    const codes = r.issues.map((i) => `${i.field}:${i.code}`);
    expect(codes).toEqual(expect.arrayContaining(["firstName:required", "dateOfBirth:invalidDate", "category:unknownCategory", "phone:invalidPhone"]));
    expect(r.values).toBeNull();
  });
  it("flags future dates, missing and unknown competitions", () => {
    expect(validateRow(raw({ dateOfBirth: "2031-01-01" }), ctx).issues[0].code).toBe("futureDate");
    expect(validateRow(raw({ competitions: "" }), ctx).issues[0].code).toBe("required");
    expect(validateRow(raw({ competitions: "JUGGLING" }), ctx).issues[0]).toMatchObject({ code: "unknownCompetition", value: "JUGGLING" });
  });
});

describe("matching", () => {
  const values = validateRow(raw({}), ctx).values!;
  it("classifies exact and likely matches", () => {
    const exact = matchPeople(values, [{ id: "x", firstName: "arun", lastName: "s", dateOfBirth: "2014-03-12" }]);
    expect(statusFromCandidates(exact)).toBe("MATCHED");
    const likely = matchPeople(values, [{ id: "y", firstName: "Arunn", lastName: "S", dateOfBirth: "2014-03-12" }]);
    expect(statusFromCandidates(likely)).toBe("DUPLICATE");
    expect(statusFromCandidates([])).toBe("NEW");
  });
  it("marks in-file duplicates against earlier rows only", () => {
    const mk = (index: number, o: Partial<RawRow>): ImportRowResult => {
      const r = raw(o);
      const v = validateRow(r, ctx);
      return { index, raw: r, status: "NEW", issues: v.issues, values: v.values, candidates: [], alreadyRegistered: false };
    };
    const out = markInFileDuplicates([mk(0, {}), mk(1, {}), mk(2, { firstName: "Arunn" }), mk(3, { firstName: "Zed", dateOfBirth: "2000-01-01" })]);
    expect(out[0].status).toBe("NEW");
    expect(out[1].status).toBe("MATCHED");
    expect(out[1].candidates[0].ref).toEqual({ kind: "row", rowIndex: 0 });
    expect(out[2].status).toBe("DUPLICATE");
    expect(out[3].status).toBe("NEW");
    // idempotent
    expect(markInFileDuplicates(out).map((r) => r.status)).toEqual(out.map((r) => r.status));
  });

  it("reconciles decisions and summarises", () => {
    const mk = (index: number, o: Partial<RawRow>): ImportRowResult => {
      const r = raw(o);
      const v = validateRow(r, ctx);
      return { index, raw: r, status: v.values ? "NEW" : "ERROR", issues: v.issues, values: v.values, candidates: [], alreadyRegistered: false };
    };
    const rows = markInFileDuplicates([mk(0, {}), mk(1, {}), mk(2, { firstName: "Arunn" }), mk(3, { category: "XX" })]);
    const d = reconcileDecisions(rows, { 2: { kind: "new" } });
    expect(d[0]).toEqual({ kind: "new" });
    expect(d[1]).toEqual({ kind: "row", rowIndex: 0 });
    expect(d[2]).toEqual({ kind: "new" });
    expect(d[3]).toBeUndefined();
    const s = summarizeImport(rows, d);
    expect(s).toMatchObject({ total: 4, createPeople: 2, linkPeople: 1, errors: 1, undecided: 0 });
    expect(summarizeImport(rows, {}).undecided).toBe(3);
  });
});
