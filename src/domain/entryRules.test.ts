import { describe, expect, it } from "vitest";
import { diffCompetitions, fillBlanks, isFirstRoundSeated, lockedChanges, mergeConflicts } from "./entryRules";

describe("isFirstRoundSeated", () => {
  it("is false with no rounds or a draft first round", () => {
    expect(isFirstRoundSeated([])).toBe(false);
    expect(isFirstRoundSeated([{ sequence: 1, status: "DRAFT" }, { sequence: 2, status: "SEATED" }])).toBe(false);
  });
  it("is true once the first round is seated or beyond", () => {
    expect(isFirstRoundSeated([{ sequence: 2, status: "DRAFT" }, { sequence: 1, status: "SEATED" }])).toBe(true);
    expect(isFirstRoundSeated([{ sequence: 1, status: "LOCKED" }])).toBe(true);
  });
});

describe("diffCompetitions / lockedChanges", () => {
  it("diffs and flags seated competitions", () => {
    const d = diffCompetitions(["a", "b"], ["b", "c"]);
    expect(d).toEqual({ added: ["c"], removed: ["a"], kept: ["b"] });
    expect(lockedChanges(d, { a: true, b: true, c: false })).toEqual(["a"]);
    expect(lockedChanges(d, {})).toEqual([]);
  });
});

describe("mergeConflicts", () => {
  it("returns shared editions", () => {
    expect(mergeConflicts([{ editionId: "1" }, { editionId: "2" }], [{ editionId: "2" }, { editionId: "3" }])).toEqual(["2"]);
    expect(mergeConflicts([{ editionId: "1" }], [{ editionId: "2" }])).toEqual([]);
  });
});

describe("fillBlanks", () => {
  it("only fills blank fields", () => {
    expect(fillBlanks({ phone: "", email: "x" }, { phone: "9", email: "y" }, ["phone", "email"])).toEqual({ phone: "9" });
  });
});
