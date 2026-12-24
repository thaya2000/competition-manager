import { describe, expect, it } from "vitest";
import { ageBackwards, formatAge, parseAge } from "./age-range";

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
  it("treats equal ends as one age and spots a backwards range", () => {
    expect(formatAge({ from: 8, to: 8 })).toBe("8");
    expect(ageBackwards({ from: 9, to: 5 })).toBe(true);
    expect(ageBackwards({ from: 5, to: null })).toBe(false);
  });
});
