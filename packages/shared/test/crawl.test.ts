import { describe, expect, it } from "vitest";
import { CRAWL, CrawlMessageSchema, SeedCompanySchema } from "../src/crawl";

describe("CRAWL", () => {
  it("has the design's values", () => {
    expect(CRAWL.closeAfterMisses).toBe(2);
    expect(CRAWL.repostWindowDays).toBe(90);
    expect(CRAWL.retireAfterMissingStreak).toBe(3);
    expect(CRAWL.detailFetchesPerRun).toBeLessThan(50);
    expect(CRAWL.userAgent).not.toMatch(/@/); // no email, no personal data
  });
});

describe("CrawlMessageSchema", () => {
  it("accepts a company and run id", () => {
    expect(CrawlMessageSchema.parse({ companyId: 3, runId: 9 })).toEqual({
      companyId: 3,
      runId: 9,
    });
  });
  it.each([{}, { companyId: 0, runId: 1 }, { companyId: 1.5, runId: 1 }, { companyId: 1 }])(
    "rejects %j",
    (bad) => {
      expect(CrawlMessageSchema.safeParse(bad).success).toBe(false);
    },
  );
});

describe("SeedCompanySchema", () => {
  const ok = { slug: "acme", name: "Acme", domain: "acme.com", ats: "lever", board_token: "acme" };
  it("accepts a seed entry", () => {
    expect(SeedCompanySchema.parse(ok)).toEqual(ok);
  });
  it("rejects an unknown ats and a bad slug", () => {
    expect(SeedCompanySchema.safeParse({ ...ok, ats: "workday" }).success).toBe(false);
    expect(SeedCompanySchema.safeParse({ ...ok, slug: "Acme Inc" }).success).toBe(false);
  });
});
