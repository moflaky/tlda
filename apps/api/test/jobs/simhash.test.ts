import { describe, expect, it } from "vitest";
import { hamming, simhash64 } from "../../src/jobs";
import { BLOG_ARTICLE, REAL_POST, REAL_POST_PLUS_PARAGRAPH, UNRELATED_POST } from "./fixtures";

describe("simhash64", () => {
  it("returns 16 lowercase hex chars, deterministically", () => {
    const h = simhash64(REAL_POST);
    expect(h).toMatch(/^[a-f0-9]{16}$/);
    expect(simhash64(REAL_POST)).toBe(h);
  });

  it("ignores case, punctuation and whitespace", () => {
    expect(simhash64(REAL_POST.toUpperCase().replace(/\s+/g, "  "))).toBe(simhash64(REAL_POST));
  });

  it("handles very short text", () => {
    expect(simhash64("hello")).toMatch(/^[a-f0-9]{16}$/);
    expect(simhash64("")).toBe("0000000000000000");
  });

  it("treats a post with one extra paragraph as a near-duplicate (<= 6)", () => {
    const d = hamming(simhash64(REAL_POST), simhash64(REAL_POST_PLUS_PARAGRAPH));
    expect(d).toBeLessThanOrEqual(6);
  });

  it("treats unrelated posts as far apart (> 20)", () => {
    const a = simhash64(REAL_POST);
    const d1 = hamming(a, simhash64(UNRELATED_POST));
    const d2 = hamming(a, simhash64(BLOG_ARTICLE));
    expect(d1).toBeGreaterThan(20);
    expect(d2).toBeGreaterThan(20);
  });
});

describe("hamming", () => {
  it("counts differing bits", () => {
    expect(hamming("0000000000000000", "0000000000000000")).toBe(0);
    expect(hamming("0000000000000000", "ffffffffffffffff")).toBe(64);
    expect(hamming("000000000000000f", "0000000000000001")).toBe(3);
  });
});
