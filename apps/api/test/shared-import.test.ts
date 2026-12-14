import { describe, expect, it } from "vitest";
import { CAREERS_CHECK, JobInputSchema } from "@tlda/shared";
import worker from "../src/index";

describe("api scaffold", () => {
  it("resolves @tlda/shared", () => {
    expect(CAREERS_CHECK.maxFetchesPerCronRun).toBeGreaterThan(0);
    expect(typeof JobInputSchema.parse).toBe("function");
  });
  it("exports fetch and scheduled handlers", () => {
    expect(typeof worker.fetch).toBe("function");
    expect(typeof worker.scheduled).toBe("function");
  });
});
