import { describe, expect, it } from "vitest";
import {
  averageScore,
  cmp4,
  eq4,
  formatScore,
  judgeTotal,
  round4,
  sheetCompleteness,
  validateMark,
} from "./scoring";

describe("validateMark", () => {
  it("accepts in-range multiples of step", () => {
    expect(validateMark(0, 40, 0.5).ok).toBe(true);
    expect(validateMark(40, 40, 0.5).ok).toBe(true);
    expect(validateMark(12.5, 40, 0.5).ok).toBe(true);
    expect(validateMark(0.3, 40, 0.1).ok).toBe(true); // float-safe
    expect(validateMark(0.7, 40, 0.1).ok).toBe(true);
  });
  it("rejects problems", () => {
    expect(validateMark(-1, 40, 1).error).toBe("NEGATIVE");
    expect(validateMark(41, 40, 1).error).toBe("ABOVE_MAX");
    expect(validateMark(40.0001, 40, 0.0001).error).toBe("ABOVE_MAX");
    expect(validateMark(12.3, 40, 0.5).error).toBe("NOT_MULTIPLE_OF_STEP");
    expect(validateMark(NaN, 40, 1).error).toBe("NOT_A_NUMBER");
    expect(validateMark(Infinity, 40, 1).error).toBe("NOT_A_NUMBER");
  });
});

describe("judgeTotal / averageScore", () => {
  it("sums without float error", () => {
    expect(judgeTotal([0.1, 0.2])).toBe(0.3);
    expect(judgeTotal([])).toBe(0);
    expect(judgeTotal([10, 20.5, 30])).toBe(60.5);
  });
  it("averages across 1..5 judges", () => {
    expect(averageScore([80])).toBe(80);
    expect(averageScore([80, 70])).toBe(75);
    expect(averageScore([70, 71, 73])).toBe(71.3333);
    expect(averageScore([90.5, 85.25, 88, 91])).toBe(88.6875);
    expect(averageScore([1, 2, 3, 4, 5])).toBe(3);
  });
  it("returns null with no submitted sheets", () => expect(averageScore([])).toBeNull());
});

describe("4dp compare", () => {
  it("treats float noise as equal", () => {
    expect(eq4(0.1 + 0.2, 0.3)).toBe(true);
    expect(cmp4(71.3333, 71.3334)).toBeLessThan(0);
    expect(round4(2.00005)).toBe(2.0001);
  });
  it("formats", () => {
    expect(formatScore(71.3333)).toBe("71.33");
    expect(formatScore(null)).toBe("");
  });
});

describe("sheetCompleteness", () => {
  const marks = { a: { c1: 5, c2: 6 }, b: { c1: 4 }, c: { c1: 0, c2: 0 } };
  it("reports missing cells for present participants only", () => {
    const r = sheetCompleteness(["a", "b"], ["c1", "c2"], marks);
    expect(r.complete).toBe(false);
    expect(r.missing).toEqual([{ participantId: "b", criterionId: "c2" }]);
  });
  it("zero counts as filled", () => {
    expect(sheetCompleteness(["c"], ["c1", "c2"], marks).complete).toBe(true);
  });
  it("participant with no marks at all is incomplete; absent ones ignored", () => {
    expect(sheetCompleteness(["z"], ["c1"], marks).missing).toHaveLength(1);
    expect(sheetCompleteness([], ["c1"], marks).complete).toBe(true);
  });
  it("null values are missing", () => {
    expect(sheetCompleteness(["a"], ["c1"], { a: { c1: null } }).complete).toBe(false);
  });
});
