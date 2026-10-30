import { describe, expect, it } from "vitest";
import { allowedTransitions, canTransition } from "./editionStatus";

describe("edition status flow", () => {
  it("allows adjacent steps only", () => {
    expect(allowedTransitions("DRAFT")).toEqual(["REGISTRATION"]);
    expect(allowedTransitions("PLANNING")).toEqual(["REGISTRATION", "COMPETING"]);
    expect(canTransition("DRAFT", "COMPETING")).toBe(false);
    expect(canTransition("RESULTS", "ARCHIVED")).toBe(true);
    expect(allowedTransitions("ARCHIVED")).toEqual(["RESULTS"]);
  });
});
