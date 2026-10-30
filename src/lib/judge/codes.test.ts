import { beforeAll, describe, expect, it } from "vitest";
import { CODE_ALPHABET, formatCode, generateCode, generateLinkToken, hashCode, hashLinkToken, normalizeCode } from "./codes";

beforeAll(() => { process.env.CODE_PEPPER = "test-pepper"; });

describe("judge codes", () => {
  it("generates 8 unambiguous characters", () => {
    for (let i = 0; i < 50; i++) {
      const c = generateCode();
      expect(c).toHaveLength(8);
      expect([...c].every((ch) => CODE_ALPHABET.includes(ch))).toBe(true);
    }
  });
  it("formats and normalizes", () => {
    expect(formatCode("abcd2345")).toBe("ABCD-2345");
    expect(normalizeCode(" abcd-2345 ")).toBe("ABCD2345");
  });
  it("hash ignores case and dash", () => {
    expect(hashCode("abcd-2345")).toBe(hashCode("ABCD2345"));
    expect(hashCode("ABCD2345")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashCode("ABCD2345")).not.toBe(hashCode("ABCD2346"));
  });
  it("link tokens are url-safe and hashed", () => {
    const t = generateLinkToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hashLinkToken(t)).toMatch(/^[0-9a-f]{64}$/);
  });
});
