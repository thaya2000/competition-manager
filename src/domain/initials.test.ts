import { describe, expect, it } from "vitest";
import { initials } from "./initials";

describe("initials", () => {
  it("takes the first and last word", () => expect([initials("site admin"), initials("A. B. Kumar"), initials("Mala"), initials("  ")]).toEqual(["SA", "AK", "M", ""]));
  it("keeps a whole Tamil letter", () => expect(initials("கீதா மோகன்")).toBe("கீமோ"));
});
