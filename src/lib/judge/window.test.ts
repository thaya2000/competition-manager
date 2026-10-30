import { describe, expect, it } from "vitest";
import { utcToZonedInput, zonedInputToUtc, zonedToUtc } from "./window";

describe("zone helpers", () => {
  it("converts Colombo wall time to UTC", () => {
    expect(zonedToUtc("2026-11-01", "06:00", "Asia/Colombo").toISOString()).toBe("2026-11-01T00:30:00.000Z");
    expect(zonedToUtc("2026-11-01", "23:59", "UTC").toISOString()).toBe("2026-11-01T23:59:00.000Z");
  });
  it("round trips", () => {
    const d = zonedInputToUtc("2026-11-01T09:15", "Asia/Kolkata");
    expect(utcToZonedInput(d, "Asia/Kolkata")).toBe("2026-11-01T09:15");
  });
});
