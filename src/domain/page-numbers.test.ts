import { describe, expect, it } from "vitest";
import { pageNumbers } from "./page-numbers";

describe("pageNumbers", () => {
  it("shows every page when there are few", () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(2, 4)).toEqual([1, 2, 3, 4]);
  });
  it("keeps the ends and the neighbours", () => {
    expect(pageNumbers(1, 8)).toEqual([1, 2, null, 8]);
    expect(pageNumbers(7, 13)).toEqual([1, null, 6, 7, 8, null, 13]);
    expect(pageNumbers(13, 13)).toEqual([1, null, 12, 13]);
  });
  it("never hides just one page", () => {
    expect(pageNumbers(4, 13)).toEqual([1, 2, 3, 4, 5, null, 13]);
    expect(pageNumbers(10, 13)).toEqual([1, null, 9, 10, 11, 12, 13]);
  });
});
