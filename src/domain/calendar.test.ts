import { describe, expect, it } from "vitest";
import { monthCells, typedDate, shiftMonth, showDate, toIso, addDays } from "./calendar";

describe("typedDate", () => {
  it("reads day-first and ISO forms", () => {
    for (const s of ["05/09/2015", "5-9-2015", "5.9.2015", "05092015", "2015-09-05"]) expect(toIso(typedDate(s)!)).toBe("2015-09-05");
  });
  it("rejects dates that do not exist", () => {
    for (const s of ["31/02/2015", "29/02/2015", "1/13/2015", "5/9/15", "05092", "soon", ""]) expect(typedDate(s)).toBeNull();
    expect(typedDate("29/02/2016")).not.toBeNull();
  });
});

describe("calendar grid", () => {
  it("shows dates day first", () => expect([showDate("2026-12-22"), showDate("")]).toEqual(["22/12/2026", ""]));
  it("moves across years", () => expect([shiftMonth(2026, 12, 1), shiftMonth(2026, 1, -1)]).toEqual([{ y: 2027, m: 1 }, { y: 2025, m: 12 }]));
  it("pads to whole Monday-first weeks", () => {
    const c = monthCells(2026, 12); // 1 December 2026 is a Tuesday
    expect(c.slice(0, 3)).toEqual([null, 1, 2]);
    expect(c.length % 7).toBe(0);
    expect(c.filter(Boolean)).toHaveLength(31);
  });
});

describe("addDays", () => {
  it("crosses months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });
});
