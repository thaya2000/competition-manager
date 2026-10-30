import { describe, expect, it } from "vitest";
import { changedCount, diffJson, formatValue } from "./diff";

describe("diffJson", () => {
  it("marks added, removed, changed and same keys", () => {
    const rows = diffJson({ a: 1, b: 2, c: 3 }, { a: 1, b: 5, d: 4 });
    const by = Object.fromEntries(rows.map((r) => [r.path, r.kind]));
    expect(by).toEqual({ a: "same", b: "changed", c: "removed", d: "added" });
    expect(changedCount(rows)).toBe(3);
  });
  it("recurses into nested objects and arrays", () => {
    const rows = diffJson({ x: { y: [1, 2] } }, { x: { y: [1, 3, 4] } });
    expect(rows.find((r) => r.path === "x.y[1]")).toMatchObject({ kind: "changed", before: 2, after: 3 });
    expect(rows.find((r) => r.path === "x.y[2]")?.kind).toBe("added");
  });
  it("handles null/undefined sides", () => {
    expect(diffJson(null, { a: 1 })).toEqual([{ path: "a", kind: "added", after: 1 }]);
    expect(diffJson({ a: 1 }, undefined)).toEqual([{ path: "a", kind: "removed", before: 1 }]);
    expect(diffJson(undefined, undefined)).toEqual([]);
  });
  it("handles scalar roots", () => {
    expect(diffJson(1, 2)[0]).toMatchObject({ path: "(value)", kind: "changed" });
  });
});

describe("formatValue", () => {
  it("formats leaves", () => {
    expect(formatValue("hi")).toBe("hi");
    expect(formatValue(null)).toBe("null");
    expect(formatValue(3)).toBe("3");
    expect(formatValue(undefined)).toBe("");
  });
});
