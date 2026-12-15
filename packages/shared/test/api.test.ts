import { describe, expect, it } from "vitest";
import {
  CompaniesQuerySchema,
  CompanyPostingsQuerySchema,
  ExploreQuerySchema,
  IdParamSchema,
  PostingSummarySchema,
  PulseSchema,
  SlugParamSchema,
} from "../src";

describe("query schemas", () => {
  it("defaults the postings status to open and rejects unknown ones", () => {
    expect(CompanyPostingsQuerySchema.parse({}).status).toBe("open");
    expect(CompanyPostingsQuerySchema.safeParse({ status: "all" }).success).toBe(false);
  });
  it("trims q and rejects an empty or very long one", () => {
    expect(CompaniesQuerySchema.parse({ q: "  acme " }).q).toBe("acme");
    expect(CompaniesQuerySchema.safeParse({ q: "   " }).success).toBe(false);
    expect(CompaniesQuerySchema.safeParse({ q: "x".repeat(61) }).success).toBe(false);
  });
  it("normalizes the explore state and rejects unknown roles", () => {
    expect(ExploreQuerySchema.parse({ state: "ca" }).state).toBe("CA");
    expect(ExploreQuerySchema.safeParse({ role: "wizard" }).success).toBe(false);
    expect(ExploreQuerySchema.safeParse({ state: "California" }).success).toBe(false);
    expect(ExploreQuerySchema.safeParse({ remote: "yes" }).success).toBe(false);
  });
  it("validates path params", () => {
    expect(SlugParamSchema.safeParse("acme-co").success).toBe(true);
    expect(SlugParamSchema.safeParse("Acme").success).toBe(false);
    expect(SlugParamSchema.safeParse("a/b").success).toBe(false);
    expect(IdParamSchema.parse("42")).toBe(42);
    expect(IdParamSchema.safeParse("0").success).toBe(false);
    expect(IdParamSchema.safeParse("1.5").success).toBe(false);
    expect(IdParamSchema.safeParse("abc").success).toBe(false);
  });
});

describe("response schemas", () => {
  it("accepts a posting with no pay and no known start", () => {
    const ok = PostingSummarySchema.safeParse({
      id: 1,
      title: "Engineer",
      url: "https://x.test/1",
      department: null,
      location: null,
      remote: null,
      role: "software",
      state: null,
      first_seen_at: "2026-12-01T00:00:00.000Z",
      posted_at: null,
      baseline: false,
      days_open: null,
      closed_at: null,
      repost_count: 0,
      salary: null,
      pay_checked: true,
    });
    expect(ok.success).toBe(true);
  });
  it("accepts an empty pulse before the first rollup", () => {
    const ok = PulseSchema.safeParse({
      as_of: null,
      market: null,
      week: { days: 0, opened: 0, closed: 0, since: null },
      ages: null,
      software_salary_p50: null,
      hiring: [],
      slowing: [],
      pay_transparency: { states: ["CA"], open_count: 0, pct_with_salary: null },
    });
    expect(ok.success).toBe(true);
  });
});
