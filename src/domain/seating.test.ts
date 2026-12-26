import { describe, expect, it } from "vitest";
import { assignLanes, detectConflicts, generateSeatOrder, peakLoad } from "./seating";

const H = 3600_000;
const rooms = [{ id: "A", capacity: 30 }, { id: "B", capacity: 10 }];

describe("detectConflicts", () => {
  it("flags same-room overlap on both rounds", () => {
    const r = detectConflicts(
      [{ id: "1", roomId: "A", startMs: 0, seats: 5, durationMs: H }, { id: "2", roomId: "A", startMs: H / 2, seats: 5, durationMs: H }, { id: "3", roomId: "A", startMs: H, seats: 5, durationMs: H }],
      rooms,
    );
    expect(r.get("1")).toEqual([{ type: "overlap", withRoundId: "2" }]);
    expect(r.get("2")).toEqual([{ type: "overlap", withRoundId: "1" }, { type: "overlap", withRoundId: "3" }]);
    expect(r.get("3")).toEqual([{ type: "overlap", withRoundId: "2" }]);
  });
  it("touching intervals and different rooms are fine", () => {
    const r = detectConflicts([{ id: "1", roomId: "A", startMs: 0, seats: 5, durationMs: H }, { id: "2", roomId: "B", startMs: 0, seats: 5, durationMs: H }, { id: "3", roomId: "A", startMs: H, seats: 5, durationMs: H }], rooms);
    expect(r.size).toBe(0);
  });
  it("flags over capacity and ignores unscheduled rounds", () => {
    const r = detectConflicts([{ id: "1", roomId: "B", startMs: 0, seats: 11, durationMs: H }, { id: "2", roomId: "B", startMs: null, seats: 99, durationMs: H }], rooms);
    expect(r.get("1")).toEqual([{ type: "capacity", seats: 11, capacity: 10 }]);
    expect(r.has("2")).toBe(false);
  });
});

describe("peakLoad", () => {
  it("sums simultaneous rounds", () => {
    const rs = [{ id: "1", roomId: "A", startMs: 0, seats: 10, durationMs: H }, { id: "2", roomId: "A", startMs: H / 2, seats: 7, durationMs: H }, { id: "3", roomId: "A", startMs: 2 * H, seats: 12, durationMs: H }];
    expect(peakLoad(rs, "A")).toBe(17);
  });
});

describe("generateSeatOrder", () => {
  const items = ["26-JR-0010", "26-JR-0002", "26-JR-0001"].map((indexNumber, i) => ({ id: `p${i}`, indexNumber }));
  it("orders by index numerically", () => expect(generateSeatOrder(items, "INDEX")).toEqual(["p2", "p1", "p0"]));
  it("random is reproducible per seed and a permutation", () => {
    const a = generateSeatOrder(items, "RANDOM", 7);
    expect(generateSeatOrder(items, "RANDOM", 7)).toEqual(a);
    expect([...a].sort()).toEqual(["p0", "p1", "p2"]);
  });
});

describe("assignLanes", () => {
  it("reuses a lane once it is free and opens another on overlap", () => {
    const lanes = assignLanes([{ id: "a", start: 0, end: 60 }, { id: "b", start: 30, end: 90 }, { id: "c", start: 60, end: 120 }]);
    expect([lanes.get("a"), lanes.get("b"), lanes.get("c")]).toEqual([0, 1, 0]);
  });
});
