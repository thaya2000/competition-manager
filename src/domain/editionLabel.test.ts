import { describe, expect, it } from "vitest";
import { editionLabel } from "./editionLabel";

describe("editionLabel", () => {
  it("adds the year only when the name lacks it", () => {
    expect(editionLabel(2026, "Annual Competitions")).toBe("2026 · Annual Competitions");
    expect(editionLabel(2026, "Memorial Competition 2026")).toBe("Memorial Competition 2026");
  });
});
