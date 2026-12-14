import { describe, expect, it } from "vitest";
import { CRAWL, CrawlMessageSchema } from "@tlda/shared";
import worker from "../src/index";

describe("api scaffold", () => {
  it("resolves @tlda/shared", () => {
    expect(CRAWL.detailFetchesPerRun).toBeGreaterThan(0);
    expect(typeof CrawlMessageSchema.parse).toBe("function");
  });
  it("exports fetch and scheduled handlers", () => {
    expect(typeof worker.fetch).toBe("function");
    expect(typeof worker.scheduled).toBe("function");
  });
});
