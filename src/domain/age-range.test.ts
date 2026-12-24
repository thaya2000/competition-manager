import { describe, expect, it } from "vitest";
import { ageMode, ageProblem, formatAge, parseAge, toSingle } from "./age-range";

describe("age range", () => {
  it("round-trips a range, one age and an upper limit", () => {
    for (const s of ["10-14", "7", "-9"]) expect(formatAge(parseAge(s)!)).toBe(s);
  });
  it("reads older notes", () => {
    expect(parseAge("Age 10 to 14 on 1 January")).toEqual({ from: 10, to: 14 });
    expect(parseAge("Age 9 and under on 1 January")).toEqual({ from: null, to: 9 });
  });
  it("leaves other notes alone", () => {
    for (const s of ["Grades 6 to 8", "", null]) expect(parseAge(s)).toBeNull();
  });
  it("treats equal ends as one age", () => {
    expect(formatAge({ from: 8, to: 8 })).toBe("8");
  });
  it("picks the switch position and keeps the age when switching to single", () => {
    expect(ageMode({ from: 7, to: null })).toBe("single");
    expect(ageMode({ from: null, to: 9 })).toBe("range");
    expect(ageMode({ from: null, to: null })).toBe("range");
    expect(toSingle({ from: null, to: 9 })).toEqual({ from: 9, to: null });
  });
  it("asks for a missing or backwards upper end only in a range", () => {
    expect(ageProblem("range", { from: 5, to: null })).toBe("needsTo");
    expect(ageProblem("range", { from: 9, to: 5 })).toBe("backwards");
    expect(ageProblem("range", { from: null, to: 9 })).toBeNull();
    expect(ageProblem("single", { from: 5, to: null })).toBeNull();
  });
});
