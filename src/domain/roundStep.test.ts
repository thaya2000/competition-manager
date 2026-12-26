import { describe, expect, it } from "vitest";
import { stepOf } from "./roundStep";

describe("stepOf", () => {
  it("groups locked and published as done", () => {
    expect([stepOf("DRAFT"), stepOf("LOCKED"), stepOf("PUBLISHED"), stepOf("?")]).toEqual(["notSeated", "done", "done", "notSeated"]);
  });
});
