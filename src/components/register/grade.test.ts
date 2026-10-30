import { describe, expect, it } from "vitest";
import { suggestNextGrade } from "./grade";

describe("suggestNextGrade", () => {
  it("steps through pre-school", () => {
    expect(suggestNextGrade("LKG")).toBe("UKG");
    expect(suggestNextGrade("ukg")).toBe("Grade 1");
  });
  it("adds one to numeric grades", () => {
    expect(suggestNextGrade("Grade 3")).toBe("Grade 4");
    expect(suggestNextGrade("7")).toBe("Grade 8");
  });
  it("returns null for free text or empty", () => {
    expect(suggestNextGrade("Year Six")).toBeNull();
    expect(suggestNextGrade("")).toBeNull();
    expect(suggestNextGrade(null)).toBeNull();
  });
});
