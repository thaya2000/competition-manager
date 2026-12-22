import { describe, expect, it } from "vitest";
import { datesBetween, dropStart, hourRange, lanes, snapMinutes } from "./timetableView";

describe("timetable layout", () => {
  it("snaps a drop to five minutes and keeps it inside the day", () => {
    expect(snapMinutes(62)).toBe(60);
    expect(dropStart(480, 62, 60)).toBe(540);
    expect(dropStart(480, -999, 60)).toBe(0);
    expect(dropStart(480, 5000, 60)).toBe(1380);
  });
  it("shows the working day, stretched to whole hours around what is placed", () => {
    expect(hourRange([])).toEqual({ start: 480, end: 1020 });
    expect(hourRange([{ start: 450, end: 1090 }])).toEqual({ start: 420, end: 1140 });
  });
  it("puts overlapping cards side by side", () => {
    const l = lanes([{ id: "a", start: 0, end: 60 }, { id: "b", start: 30, end: 90 }, { id: "c", start: 90, end: 120 }]);
    expect(l.get("a")).toEqual({ lane: 0, of: 2 });
    expect(l.get("b")).toEqual({ lane: 1, of: 2 });
    expect(l.get("c")).toEqual({ lane: 0, of: 1 });
  });
  it("lists the event days", () => {
    expect(datesBetween("2026-09-20", "2026-09-22")).toEqual(["2026-09-20", "2026-09-21", "2026-09-22"]);
    expect(datesBetween("2026-09-20", "2026-09-19")).toEqual([]);
  });
});
