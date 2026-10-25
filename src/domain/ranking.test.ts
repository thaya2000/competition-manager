import { describe, expect, it } from "vitest";
import { rank, winners, type RankInput } from "./ranking";

const mk = (scores: (number | null)[], absent: number[] = []): RankInput[] =>
  scores.map((score, i) => ({ id: `p${i}`, score, present: !absent.includes(i) }));
const places = (r: ReturnType<typeof rank>) => r.map((x) => x.place);

describe("rank", () => {
  it("no ties", () => {
    const r = rank(mk([70, 90, 80]));
    expect(r.map((x) => x.id)).toEqual(["p1", "p2", "p0"]);
    expect(places(r)).toEqual([1, 2, 3]);
  });
  it("two-way tie STANDARD vs DENSE", () => {
    const items = mk([90, 90, 80, 70]);
    expect(places(rank(items, "STANDARD"))).toEqual([1, 1, 3, 4]);
    expect(places(rank(items, "DENSE"))).toEqual([1, 1, 2, 3]);
  });
  it("three-way tie", () => {
    const items = mk([80, 90, 80, 80, 70]);
    expect(places(rank(items, "STANDARD"))).toEqual([1, 2, 2, 2, 5]);
    expect(places(rank(items, "DENSE"))).toEqual([1, 2, 2, 2, 3]);
  });
  it("all equal", () => {
    expect(places(rank(mk([50, 50, 50])))).toEqual([1, 1, 1]);
    expect(places(rank(mk([50, 50, 50]), "DENSE"))).toEqual([1, 1, 1]);
  });
  it("defaults to STANDARD", () => expect(places(rank(mk([9, 9, 8])))).toEqual([1, 1, 3]));
  it("absentees and null scores are unranked, listed last", () => {
    const r = rank(mk([60, 99, null, 80], [1]));
    expect(r.map((x) => [x.id, x.place])).toEqual([
      ["p3", 1],
      ["p0", 2],
      ["p1", null],
      ["p2", null],
    ]);
  });
  it("compares at 4dp (float noise ties)", () => {
    expect(places(rank(mk([0.1 + 0.2, 0.3])))).toEqual([1, 1]);
    expect(places(rank(mk([71.3333, 71.3334])))).toEqual([1, 2]);
  });
  it("empty", () => expect(rank([])).toEqual([]));
});

describe("winners", () => {
  it("takes place <= winnerPlaces, including ties", () => {
    const r = rank(mk([90, 90, 90, 80, 70]));
    expect(winners(r, 3)).toHaveLength(3);
    const r2 = rank(mk([100, 90, 90, 80]));
    expect(winners(r2, 2)).toHaveLength(3);
    expect(winners(rank(mk([100, 90, 80, 70])), 3)).toHaveLength(3);
  });
  it("DENSE can produce more winners than STANDARD", () => {
    const items = mk([100, 100, 90, 80]);
    expect(winners(rank(items, "STANDARD"), 2)).toHaveLength(2);
    expect(winners(rank(items, "DENSE"), 2)).toHaveLength(3);
  });
  it("excludes unranked", () => {
    expect(winners(rank(mk([50, 60], [1])), 3)).toHaveLength(1);
  });
});
