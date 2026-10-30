import { describe, expect, it } from "vitest";
import { roundLabelParts } from "./roundLabel";

describe("roundLabelParts", () => {
  it("maps stage and sequence", () => {
    expect(roundLabelParts("SINGLE", 1)).toEqual({ kind: "single" });
    expect(roundLabelParts("FINAL", 4)).toEqual({ kind: "final" });
    expect(roundLabelParts("HEAT", 1)).toEqual({ kind: "heat", letter: "A" });
    expect(roundLabelParts("HEAT", 3)).toEqual({ kind: "heat", letter: "C" });
    expect(roundLabelParts("HEAT", 27)).toEqual({ kind: "heat", letter: "AA" });
  });
});
