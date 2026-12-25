import { describe, expect, it } from "vitest";
import { categoryForGrade, suggestNextGrade } from "./grade";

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

describe("categoryForGrade", () => {
  const categories = ["LKG", "Grade 4", "Middle (Grades 8 and 9)", "Senior (Grades 10 to 13)", "Open"].map((name) => ({ name }));

  it("picks the category named after the grade or listing it", () => {
    expect(categoryForGrade("grade 4", categories)?.name).toBe("Grade 4");
    expect(categoryForGrade("LKG", categories)?.name).toBe("LKG");
    expect(categoryForGrade("Grade 9", categories)?.name).toBe("Middle (Grades 8 and 9)");
    expect(categoryForGrade("Grade 12", categories)?.name).toBe("Senior (Grades 10 to 13)");
  });

  it("leaves the choice alone when the names do not say", () => {
    expect(categoryForGrade("Grade 2", categories)).toBeNull();
    expect(categoryForGrade("Adult", categories)).toBeNull();
  });
});
