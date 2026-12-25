import { describe, expect, it } from "vitest";
import { pageOf } from "./pages";

const items = Array.from({ length: 12 }, (_, i) => i + 1);

describe("pageOf", () => {
  it("cuts the list and counts from one", () => {
    expect(pageOf(items, 2, 10)).toEqual({ rows: [11, 12], page: 2, pages: 2, from: 11, to: 12, total: 12 });
  });
  it("stays inside the list", () => {
    expect(pageOf(items, 9, 10).page).toBe(2);
    expect(pageOf(items, 0, 10).page).toBe(1);
    expect(pageOf([], 1, 10)).toMatchObject({ rows: [], pages: 1, from: 0, to: 0 });
  });
});
