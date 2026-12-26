import { describe, expect, it } from "vitest";
import { roundMinutes } from "./eventTime";

describe("roundMinutes", () => {
  it("multiplies by the children and rounds up to five", () => expect(roundMinutes(3, true, 17)).toBe(55));
  it("ignores the children for a whole-round time", () => expect(roundMinutes(45, false, 90)).toBe(45));
  it("stays between five minutes and a day", () => {
    expect(roundMinutes(1, true, 0)).toBe(5);
    expect(roundMinutes(10, true, 500)).toBe(1440);
  });
});
