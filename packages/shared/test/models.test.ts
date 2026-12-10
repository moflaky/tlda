import { describe, expect, it } from "vitest";
import { MODEL_PRICES, costMicros } from "../src";

const u = (inputTokens: number, outputTokens: number, cachedInputTokens = 0) => ({
  inputTokens,
  cachedInputTokens,
  outputTokens,
});

describe("costMicros", () => {
  it("5,000 in + 1,000 out on claude-haiku-5-5 = 1,000 micros", () => {
    expect(costMicros("claude-haiku-5-5", u(5_000, 1_000))).toBe(1_000);
  });
  it("prices sonnet and cached input", () => {
    expect(costMicros("claude-sonnet-5-5", u(1_000, 1_000, 1_000))).toBe(2_000 + 100 + 10_000);
  });
  it("prices cache writes separately, in integer micros", () => {
    const w = (cacheWriteTokens: number, cachedInputTokens = 0) => ({
      inputTokens: 0,
      cachedInputTokens,
      cacheWriteTokens,
      outputTokens: 0,
    });
    expect(costMicros("claude-haiku-5-5", w(8_000))).toBe(1_000); // 8,000 x 0.125
    expect(costMicros("claude-sonnet-5-5", w(1_000))).toBe(2_500); // 1,000 x 2.5
    expect(costMicros("claude-haiku-5-5", w(1_000, 4_000))).toBe(125 + 40);
    expect(Number.isInteger(costMicros("claude-haiku-5-5", w(3)))).toBe(true);
    expect(costMicros("claude-haiku-5-5", w(3))).toBe(1); // 0.375 rounds up
  });
  it("unknown model prices at the most expensive", () => {
    const usage = u(5_000, 1_000);
    expect(costMicros("mystery-model", usage)).toBe(costMicros("claude-sonnet-5-5", usage));
    expect(costMicros("mystery-model", usage)).toBeGreaterThan(
      costMicros("claude-haiku-5-5", usage),
    );
  });
  it("fallback picks the max even when a cheaper model is listed after it", () => {
    MODEL_PRICES["tmp-cheap"] = {
      inputPerMTok: 0.01,
      cachedInputPerMTok: 0.01,
      cacheWritePerMTok: 0.01,
      outputPerMTok: 0.01,
    };
    try {
      expect(costMicros("mystery-model", u(5_000, 1_000))).toBe(
        costMicros("claude-sonnet-5-5", u(5_000, 1_000)),
      );
    } finally {
      delete MODEL_PRICES["tmp-cheap"];
    }
  });
  it("returns integers, rounding up", () => {
    const c = costMicros("claude-haiku-5-5", u(1, 0));
    expect(Number.isInteger(c)).toBe(true);
    expect(c).toBe(1);
  });
  it("zero usage costs zero", () => {
    expect(costMicros("claude-haiku-5-5", u(0, 0))).toBe(0);
  });
  it("price table has every model", () => {
    expect(Object.keys(MODEL_PRICES)).toEqual(
      expect.arrayContaining(["claude-haiku-5-5", "claude-sonnet-5-5"]),
    );
  });
});
