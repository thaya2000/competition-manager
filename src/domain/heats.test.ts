import { describe, expect, it } from "vitest";
import { distributeHeats, evenSizes, heatLabel, mulberry32, seededShuffle } from "./heats";

const make = (n: number, school: (i: number) => string | null = () => null) =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    indexNumber: `26-JR-${String(i + 1).padStart(4, "0")}`,
    indexSeq: i + 1,
    school: school(i),
  }));

const sizes = (h: unknown[][]) => h.map((x) => x.length);

describe("mulberry32 / seededShuffle", () => {
  it("is reproducible", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
  it("shuffle is reproducible, a permutation, and seed-dependent", () => {
    const items = Array.from({ length: 30 }, (_, i) => i);
    const s1 = seededShuffle(items, 7);
    expect(seededShuffle(items, 7)).toEqual(s1);
    expect([...s1].sort((x, y) => x - y)).toEqual(items);
    expect(seededShuffle(items, 8)).not.toEqual(s1);
    expect(items[0]).toBe(0); // input untouched
  });
});

describe("evenSizes", () => {
  it("103 people / 4 heats => 26,26,26,25", () => expect(evenSizes(103, 4)).toEqual([26, 26, 26, 25]));
  it("exact division", () => expect(evenSizes(20, 4)).toEqual([5, 5, 5, 5]));
});

describe("distributeHeats", () => {
  it("by heat count: 103/4", () => {
    const h = distributeHeats(make(103), { heatCount: 4 });
    expect(sizes(h)).toEqual([26, 26, 26, 25]);
    expect(h.flat().length).toBe(103);
    expect(new Set(h.flat().map((p) => p.id)).size).toBe(103);
  });
  it("by target size", () => {
    const h = distributeHeats(make(103), { targetSize: 30 });
    expect(sizes(h)).toEqual([26, 26, 26, 25]);
    const h2 = distributeHeats(make(100), { targetSize: 25 });
    expect(sizes(h2)).toEqual([25, 25, 25, 25]);
  });
  it("sorts by index number in INDEX order regardless of input order", () => {
    const people = make(10).reverse();
    const h = distributeHeats(people, { heatCount: 2 });
    expect(h[0].map((p) => p.id)).toEqual(["p1", "p2", "p3", "p4", "p5"]);
  });
  it("shuffle is reproducible per seed", () => {
    const a = distributeHeats(make(40), { heatCount: 4, order: "SHUFFLE", seed: 99 });
    const b = distributeHeats(make(40), { heatCount: 4, order: "SHUFFLE", seed: 99 });
    const c = distributeHeats(make(40), { heatCount: 4, order: "SHUFFLE", seed: 100 });
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(sizes(a)).toEqual([10, 10, 10, 10]);
  });
  it("spreads schools", () => {
    const schools = ["A", "A", "A", "A", "B", "B", "B", "B"];
    const people = make(8, (i) => schools[i]);
    const h = distributeHeats(people, { heatCount: 2, spreadSchools: true });
    expect(sizes(h)).toEqual([4, 4]);
    for (const heat of h) {
      expect(heat.filter((p) => p.school === "A").length).toBe(2);
      expect(heat.filter((p) => p.school === "B").length).toBe(2);
    }
  });
  it("spread keeps sizes even with uneven schools and school-less people", () => {
    const people = make(11, (i) => (i < 5 ? "Big" : i < 8 ? "Mid" : i < 9 ? "Solo" : null));
    const h = distributeHeats(people, { heatCount: 3, spreadSchools: true });
    expect(sizes(h)).toEqual([4, 4, 3]);
    for (const heat of h) expect(heat.filter((p) => p.school === "Big").length).toBeLessThanOrEqual(2);
  });
  it("caps heat count to participants and handles empty", () => {
    expect(sizes(distributeHeats(make(2), { heatCount: 5 }))).toEqual([1, 1]);
    expect(distributeHeats([], { heatCount: 3 })).toEqual([]);
  });
  it("requires heatCount or targetSize", () => {
    expect(() => distributeHeats(make(3), {})).toThrow();
  });
});

describe("heatLabel", () => {
  it("labels A, B, ... Z, AA", () => {
    expect(heatLabel(0)).toBe("A");
    expect(heatLabel(25)).toBe("Z");
    expect(heatLabel(26)).toBe("AA");
  });
});
