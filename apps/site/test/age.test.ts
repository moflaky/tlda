import { describe, expect, it } from "vitest";
import { ageBucket, ageDistribution } from "../src/age";

describe("age bucket", () => {
  it.each([
    [0, "a1"],
    [6, "a1"],
    [29, "a1"],
    [30, "a2"],
    [44, "a2"],
    [89, "a2"],
    [90, "a3"],
    [96, "a3"],
    [364, "a3"],
    [365, "a4"],
    [1180, "a4"],
  ] as const)("%i days is %s", (days, key) => expect(ageBucket(days)).toBe(key));
  it("clamps negatives and rounds fractions down", () => {
    expect(ageBucket(-5)).toBe("a1");
    expect(ageBucket(29.9)).toBe("a1");
    expect(ageBucket(30.2)).toBe("a2");
  });
});

describe("age distribution", () => {
  it("counts per bucket, skips unknown ages and shares add up to 100", () => {
    const d = ageDistribution([1, 2, 3, 40, 100, 400, null]);
    expect(d.map((s) => s.count)).toEqual([3, 1, 1, 1]);
    expect(d.reduce((n, s) => n + s.pct, 0)).toBe(100);
  });
  it("an empty list is all zeros", () => {
    expect(ageDistribution([]).map((s) => s.pct)).toEqual([0, 0, 0, 0]);
    expect(ageDistribution([null]).map((s) => s.count)).toEqual([0, 0, 0, 0]);
  });
  it("shares of three equal parts still add up to 100", () => {
    const d = ageDistribution([1, 40, 100]);
    expect(d.reduce((n, s) => n + s.pct, 0)).toBe(100);
  });
});
