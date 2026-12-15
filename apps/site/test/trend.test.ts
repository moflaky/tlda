import { describe, expect, it } from "vitest";
import { likeForLike, likeForLikeChange } from "../src/trend";

const day = (open_count: number, opened = 0, closed = 0) => ({ open_count, opened, closed });

describe("likeForLike", () => {
  it("does not count a newly added company's board as growth", () => {
    // Dec 14 to 15: 796 to 4,992 open because boards were added; 5 opened and 1 closed.
    const s = [day(796), day(4992, 5, 1)];
    expect(likeForLike(s)).toEqual([4988, 4992]);
    expect(likeForLikeChange(s)).toBeCloseTo(0.08, 2);
  });

  it("matches the recorded counts when no company is added", () => {
    const s = [day(100), day(110, 15, 5), day(90, 0, 20)];
    expect(likeForLike(s)).toEqual([100, 110, 90]);
    expect(likeForLikeChange(s)).toBeCloseTo(-10);
  });

  it("has no change for a single day, an empty series or a start of zero", () => {
    expect(likeForLikeChange([])).toBeNull();
    expect(likeForLikeChange([day(5)])).toBeNull();
    expect(likeForLikeChange([day(0), day(4, 4, 0)])).toBeNull();
  });
});
