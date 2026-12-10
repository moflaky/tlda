import { describe, expect, it } from "vitest";
import { costMicros } from "@tlda/shared";
import worker from "../src/index";

describe("api scaffold", () => {
  it("resolves @tlda/shared", () => {
    expect(typeof costMicros).toBe("function");
    expect(
      costMicros("claude-haiku-5-5", {
        inputTokens: 5000,
        cachedInputTokens: 0,
        outputTokens: 1000,
      }),
    ).toBe(1000);
  });
  it("exports fetch and scheduled handlers", () => {
    expect(typeof worker.fetch).toBe("function");
    expect(typeof worker.scheduled).toBe("function");
  });
});
