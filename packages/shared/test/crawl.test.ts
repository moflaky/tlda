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
  it("sizes chunked crawls and the first-crawl row budget inside the free tier", () => {
    // 717 postings (anthropic) = 3 chunks; the ceiling is a handful of chunks, each 3 queue ops
    expect(Math.ceil(717 / CRAWL.chunkJobs)).toBe(3);
    expect(CRAWL.maxBoardJobs).toBeGreaterThanOrEqual(791); // databricks
    expect(CRAWL.maxBoardJobs).toBeLessThan(3484); // spacex stays too_large
    expect(1 + CRAWL.detailFetchesPerRun).toBeLessThan(50); // list + details per chunk
    // the first-crawl budget leaves at least 40% of the 100,000 rows/day for everything else
    expect(CRAWL.firstCrawlRowBudgetPerDay).toBeLessThanOrEqual(60_000);
    expect(CRAWL.firstCrawlRowBudgetPerDay / CRAWL.firstCrawlRowsEstimate).toBeGreaterThan(
      CRAWL.maxFirstCrawlsPerRun,
    );
  });
  it("sizes pay rounds so a bootstrap day stays under 100,000 rows and the queue under 10,000 operations", () => {
    // pay inside daily crawls, edits and closes, rollups, and once the older Ashby / Lever rows read
    const elsewhere = 12_000 + 10_000 + 1_000 + 8_000;
    expect(CRAWL.firstCrawlAndPayRowsPerDay + elsewhere).toBeLessThanOrEqual(92_000);
    expect(CRAWL.firstCrawlRowBudgetPerDay).toBeLessThan(CRAWL.firstCrawlAndPayRowsPerDay);
    expect(CRAWL.payPostingsPerRound).toBe(CRAWL.detailFetchesPerRun);
    // every round reserves a full round's rows, so the cap bounds the messages: 3 queue operations each
    expect((CRAWL.payRowsPerDay / (CRAWL.payPostingsPerRound + 1)) * 3 + 4_300).toBeLessThan(8_000);
    expect(CRAWL.maxPayRounds * CRAWL.payPostingsPerRound).toBeGreaterThanOrEqual(
      CRAWL.maxBoardJobs,
    );
  });
});

describe("CrawlMessageSchema", () => {
  it("accepts a company and run id", () => {
    expect(CrawlMessageSchema.parse({ companyId: 3, runId: 9 })).toEqual({
      companyId: 3,
      runId: 9,
    });
  });
  it("accepts a chunk cursor", () => {
    expect(
      CrawlMessageSchema.parse({ companyId: 3, runId: 9, after: "8332467", chunk: 2 }),
    ).toEqual({
      companyId: 3,
      runId: 9,
      after: "8332467",
      chunk: 2,
    });
    expect(CrawlMessageSchema.safeParse({ companyId: 3, runId: 9, after: "" }).success).toBe(false);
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
