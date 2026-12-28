import { describe, expect, it } from "vitest";
import { boxSummary, quantile } from "../src/common/boxstats.js";

describe("box plot statistics", () => {
  it("matches hand-computed quartiles (type 7 interpolation)", () => {
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(quantile([1, 2, 3, 4], 0.25)).toBeCloseTo(1.75);
    expect(quantile([1, 2, 3, 4], 0.75)).toBeCloseTo(3.25);
    expect(quantile([10], 0.9)).toBe(10);
  });
  it("puts whiskers at the most extreme values inside 1.5 x IQR and lists the rest as outliers", () => {
    // sorted: 1..9 plus 30. q1=3.25, q3=7.75, iqr=4.5, high fence=14.5 -> 30 is an outlier, whisker stops at 9
    const b = boxSummary([1, 2, 3, 4, 5, 6, 7, 8, 9, 30]);
    expect(b).toMatchObject({ n: 10, min: 1, max: 30, whiskerLow: 1, whiskerHigh: 9, outliers: [30] });
    expect(b.median).toBeCloseTo(5.5); expect(b.q1).toBeCloseTo(3.25); expect(b.q3).toBeCloseTo(7.75);
  });
  it("has no outliers for a tight sample, and flags both tails", () => {
    expect(boxSummary([5, 5, 5, 5, 5]).outliers).toEqual([]);
    const both = boxSummary([-50, 10, 11, 12, 13, 14, 15, 60]);
    expect(both.outliers).toEqual([-50, 60]); expect(both.whiskerLow).toBe(10); expect(both.whiskerHigh).toBe(15);
  });
  it("ignores non-finite values and rejects an empty sample", () => {
    expect(boxSummary([1, NaN, 3, Infinity]).n).toBe(2);
    expect(() => boxSummary([])).toThrow();
  });
});
