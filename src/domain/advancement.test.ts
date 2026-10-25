import { describe, expect, it } from "vitest";
import { computeAdvancement, type AdvHeat } from "./advancement";

const heat = (name: string, scores: (number | null)[], absent: number[] = [], advanceCount?: number): AdvHeat => ({
  heat: name,
  advanceCount,
  entries: scores.map((score, i) => ({ id: `${name}${i}`, score, present: !absent.includes(i) })),
});
const ids = (r: ReturnType<typeof computeAdvancement>) => r.advancing.map((a) => a.id);

describe("computeAdvancement", () => {
  it("top N per heat", () => {
    const r = computeAdvancement([heat("A", [70, 90, 80, 60]), heat("B", [50, 55, 99])], 2);
    expect(ids(r)).toEqual(["A1", "A2", "B2", "B1"]);
    expect(r.notices).toEqual([]);
  });

  it("ties at cut-off all advance and produce a notice", () => {
    const r = computeAdvancement([heat("B", [90, 71.3333, 71.3333, 71.3333, 60])], 3);
    expect(ids(r)).toEqual(["B0", "B1", "B2", "B3"]);
    expect(r.notices).toEqual([{ heat: "B", advanceCount: 3, actual: 4, extra: 1, score: 71.3333 }]);
  });

  it("tie straddling cut-off with many tied", () => {
    const r = computeAdvancement([heat("A", [80, 80, 80, 80])], 1);
    expect(r.advancing).toHaveLength(4);
    expect(r.notices[0]).toMatchObject({ extra: 3, actual: 4, advanceCount: 1, score: 80 });
  });

  it("tie above the cut-off does not matter", () => {
    const r = computeAdvancement([heat("A", [90, 90, 80])], 2);
    expect(ids(r)).toEqual(["A0", "A1"]);
    expect(r.notices).toEqual([]);
  });

  it("absentees and unscored never advance", () => {
    const r = computeAdvancement([heat("A", [99, 80, 70, null], [0])], 2);
    expect(ids(r)).toEqual(["A1", "A2"]);
  });

  it("fewer participants than N: all present advance, no notice", () => {
    const r = computeAdvancement([heat("A", [50, 60], [])], 5);
    expect(r.advancing).toHaveLength(2);
    expect(r.notices).toEqual([]);
    expect(computeAdvancement([heat("E", [], [])], 3).advancing).toEqual([]);
  });

  it("per-heat override", () => {
    const r = computeAdvancement([heat("A", [3, 2, 1], [], 1), heat("B", [3, 2, 1])], 2);
    expect(ids(r)).toEqual(["A0", "B0", "B1"]);
  });

  it("returns score and heat on advancers; N<=0 advances none", () => {
    const r = computeAdvancement([heat("A", [5])], 1);
    expect(r.advancing[0]).toEqual({ heat: "A", id: "A0", score: 5 });
    expect(computeAdvancement([heat("A", [5])], 0).advancing).toEqual([]);
  });

  it("float noise does not break ties", () => {
    const r = computeAdvancement([heat("A", [0.3, 0.1 + 0.2, 0.1])], 1);
    expect(r.advancing).toHaveLength(2);
  });
});
