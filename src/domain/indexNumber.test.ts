import { describe, expect, it } from "vitest";
import {
  DEFAULT_INDEX_PATTERN,
  formatIndexNumber,
  previewIndexNumber,
  sequenceKey,
  validateIndexPattern, indexSegments, scopeFor } from "./indexNumber";

describe("formatIndexNumber", () => {
  it("formats the default pattern", () => {
    expect(formatIndexNumber(DEFAULT_INDEX_PATTERN, { year: 2026, categoryCode: "JR", seq: 42 })).toBe(
      "26-JR-0042",
    );
  });
  it("supports YYYY and custom widths", () => {
    expect(formatIndexNumber("{YYYY}/{CAT}/{SEQ:6}", { year: 2026, categoryCode: "U10", seq: 7 })).toBe(
      "2026/U10/000007",
    );
  });
  it("pads YY and does not truncate long sequences", () => {
    expect(formatIndexNumber("{YY}-{SEQ:2}", { year: 2005, categoryCode: "X", seq: 12345 })).toBe("05-12345");
  });
  it("SEQ without width is unpadded", () => {
    expect(formatIndexNumber("{SEQ}", { year: 2026, categoryCode: "X", seq: 5 })).toBe("5");
  });
  it("leaves unknown tokens untouched", () => {
    expect(formatIndexNumber("{FOO}-{SEQ:2}", { year: 2026, categoryCode: "X", seq: 5 })).toBe("{FOO}-05");
  });
});

describe("previewIndexNumber", () => {
  it("renders sample", () => expect(previewIndexNumber(DEFAULT_INDEX_PATTERN)).toBe("26-JR-0042"));
  it("accepts overrides", () => expect(previewIndexNumber("{CAT}{SEQ:3}", { categoryCode: "SR", seq: 1 })).toBe("SR001"));
});

describe("validateIndexPattern", () => {
  it("accepts default", () => expect(validateIndexPattern(DEFAULT_INDEX_PATTERN)).toEqual([]));
  it("requires SEQ", () => expect(validateIndexPattern("{YY}-{CAT}")).toContain("missing-seq"));
  it("flags unknown tokens", () => expect(validateIndexPattern("{ABC}{SEQ:3}")).toContain("unknown-token"));
  it("flags empty", () => expect(validateIndexPattern("  ")).toContain("empty"));
});

describe("sequenceKey", () => {
  it("scopes by edition or category", () => {
    expect(sequenceKey("EDITION", "JR")).toBe("EDITION");
    expect(sequenceKey("CATEGORY", "JR")).toBe("CAT:JR");
  });
});

describe("choosing a style", () => {
  it("names each part of a number", () => {
    expect(indexSegments("{YY}-{CAT}-{SEQ:4}", { year: 2028, categoryCode: "JR", seq: 1 })).toEqual([
      { text: "28", kind: "year" }, { text: "-", kind: null }, { text: "JR", kind: "group" }, { text: "-", kind: null }, { text: "0001", kind: "number" },
    ]);
  });
  it("counts across the edition when the group is not in the number", () => {
    expect(scopeFor("{SEQ:3}", "CATEGORY")).toBe("EDITION");
    expect(scopeFor("{CAT}-{SEQ:3}", "CATEGORY")).toBe("CATEGORY");
  });
});
