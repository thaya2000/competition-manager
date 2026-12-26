import { describe, expect, it } from "vitest";
import { pageNumbers } from "./page-numbers";

describe("pageNumbers", () => {
  it("shows every page when there are few", () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it("leaves gaps and keeps seven slots", () => {
    expect(pageNumbers(1, 13)).toEqual([1, 2, 3, 4, 5, null, 13]);
    expect(pageNumbers(7, 13)).toEqual([1, null, 6, 7, 8, null, 13]);
    expect(pageNumbers(13, 13)).toEqual([1, null, 9, 10, 11, 12, 13]);
    for (let p = 1; p <= 13; p++) expect(pageNumbers(p, 13)).toHaveLength(7);
  });
});
