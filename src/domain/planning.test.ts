import { describe, expect, it } from "vitest";
import { heatsAllLocked, planLockState, suggestFormat } from "./planning";

const rounds = (...statuses: string[]) => statuses.map((status) => ({ status }));

describe("planning", () => {
  it("locks a plan once seated, and freezes it once marking starts", () => {
    expect(planLockState(rounds("DRAFT", "DRAFT"))).toBe("open");
    expect(planLockState(rounds("DRAFT", "SEATED"))).toBe("seated");
    expect(planLockState(rounds("SEATED", "MARKING"))).toBe("frozen");
  });
  it("suggests heats only above the threshold", () => {
    expect(suggestFormat(30, 30)).toBe("SINGLE");
    expect(suggestFormat(31, 30)).toBe("HEATS_FINAL");
  });
  it("needs every heat locked, and at least one", () => {
    expect(heatsAllLocked([])).toBe(false);
    expect(heatsAllLocked(rounds("LOCKED", "PUBLISHED"))).toBe(true);
    expect(heatsAllLocked(rounds("LOCKED", "MARKING"))).toBe(false);
  });
});
