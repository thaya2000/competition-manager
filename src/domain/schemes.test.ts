import { describe, expect, it } from "vitest";
import { criterionSchema, schemeTotal } from "./schemes";

describe("scheme schema", () => {
  it("totals without float drift", () => {
    expect(schemeTotal([{ maxMarks: 0.1 }, { maxMarks: 0.2 }, { maxMarks: 99.7 }])).toBe(100);
  });
  it("accepts a valid criterion", () => {
    expect(criterionSchema.safeParse({ name: "Content", maxMarks: 20, step: 0.5 }).success).toBe(true);
  });
  it("rejects a step that does not divide max", () => {
    const r = criterionSchema.safeParse({ name: "A", maxMarks: 10, step: 3 });
    expect(r.success).toBe(false);
  });
  it("rejects zero max and empty name", () => {
    expect(criterionSchema.safeParse({ name: "", maxMarks: 0, step: 1 }).success).toBe(false);
  });
});
