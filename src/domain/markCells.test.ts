import { describe, expect, it } from "vitest";
import { markCellError, parseMarkText, rowTotalFromText } from "./markCells";

const crit = [{ id: "a", max: 40, step: 0.5 }, { id: "b", max: 10, step: 1 }];

describe("markCells", () => {
  it("parses text and decimal comma", () => {
    expect(parseMarkText(" 12,5 ")).toBe(12.5);
    expect(parseMarkText("")).toBeNull();
    expect(parseMarkText(undefined)).toBeNull();
    expect(parseMarkText("x")).toBeNull();
  });
  it("validates against max and step; empty is fine", () => {
    expect(markCellError("", crit[0])).toBeNull();
    expect(markCellError("41", crit[0])?.code).toBe("ABOVE_MAX");
    expect(markCellError("1.2", crit[0])?.code).toBe("NOT_MULTIPLE_OF_STEP");
    expect(markCellError("39.5", crit[0])).toBeNull();
  });
  it("totals valid cells only", () => {
    expect(rowTotalFromText({ a: "30", b: "11" }, crit)).toBe(30);
    expect(rowTotalFromText({ a: "30", b: "7" }, crit)).toBe(37);
    expect(rowTotalFromText(undefined, crit)).toBe(0);
  });
});
