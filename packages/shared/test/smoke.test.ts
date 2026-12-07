import { describe, expect, it } from "vitest";
import { costMicros } from "../src";

describe("shared scaffold", () => {
  it("exports costMicros", () => {
    expect(typeof costMicros).toBe("function");
  });
});
