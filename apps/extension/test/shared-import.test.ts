import { describe, expect, it } from "vitest";
import { costMicros } from "@tlda/shared";

describe("extension scaffold", () => {
  it("resolves @tlda/shared", () => {
    expect(typeof costMicros).toBe("function");
  });
});
