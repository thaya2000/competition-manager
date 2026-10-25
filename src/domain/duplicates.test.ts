import { describe, expect, it } from "vitest";
import { findDuplicates, levenshtein, normalizeName, normalizePhone } from "./duplicates";

const p = (id: string, firstName: string, lastName: string, dateOfBirth: string | null, phone?: string) => ({
  id,
  firstName,
  lastName,
  dateOfBirth,
  phone,
});

describe("normalizeName", () => {
  it("trims, collapses spaces, lowercases, strips punctuation", () => {
    expect(normalizeName("  Mary-Anne   O'Brien. ")).toBe("maryanne obrien");
  });
  it("keeps Tamil letters and combining marks", () => {
    expect(normalizeName(" தமிழ்  நாடு ")).toBe("தமிழ் நாடு");
  });
});

describe("levenshtein", () => {
  it("computes distances", () => {
    expect(levenshtein("", "abc")).toBe(3);
    expect(levenshtein("kitten", "sitting")).toBe(3);
    expect(levenshtein("same", "same")).toBe(0);
  });
});

describe("normalizePhone", () => {
  it("keeps digits only", () => expect(normalizePhone("+94 77-123 4567")).toBe("94771234567"));
});

describe("findDuplicates", () => {
  const existing = [
    p("1", "Anna", "Perera", "2012-05-01", "0771234567"),
    p("2", "Kumar", "Silva", "2011-01-01", "0711111111"),
    p("3", "Zed", "Other", null, "0700000000"),
  ];

  it("finds exact match ignoring case/punctuation/spacing", () => {
    const r = findDuplicates(p("x", " anna ", "PERERA.", "2012-05-01"), existing);
    expect(r.exact.map((e) => e.id)).toEqual(["1"]);
    expect(r.likely).toEqual([]);
  });

  it("exact requires same DOB", () => {
    const r = findDuplicates(p("x", "Anna", "Perera", "2012-05-02"), existing);
    expect(r.exact).toEqual([]);
  });

  it("likely: swapped first/last with same DOB", () => {
    const r = findDuplicates(p("x", "Perera", "Anna", "2012-05-01"), existing);
    expect(r.exact).toEqual([]);
    expect(r.likely.map((e) => e.id)).toEqual(["1"]);
  });

  it("likely: typo within distance 2 and same DOB", () => {
    const r = findDuplicates(p("x", "Ana", "Pereira", "2012-05-01"), existing);
    expect(r.likely.map((e) => e.id)).toEqual(["1"]);
  });

  it("not likely when distance > 2", () => {
    const r = findDuplicates(p("x", "Annabelle", "Perera", "2012-05-01"), existing);
    expect(r.likely).toEqual([]);
  });

  it("likely: same phone and similar name, different DOB", () => {
    const r = findDuplicates(p("x", "Anna", "Perrera", "2013-01-01", "077 123 4567"), existing);
    expect(r.likely.map((e) => e.id)).toEqual(["1"]);
  });

  it("same phone but different name is not flagged", () => {
    const r = findDuplicates(p("x", "Totally", "Different", null, "0771234567"), existing);
    expect(r).toEqual({ exact: [], likely: [] });
  });

  it("null DOB never counts as same DOB", () => {
    const r = findDuplicates(p("x", "Zed", "Other", null), existing);
    expect(r).toEqual({ exact: [], likely: [] });
  });

  it("ignores itself when id given", () => {
    const r = findDuplicates(existing[0], existing);
    expect(r.exact).toEqual([]);
  });
});
