import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CompaniesPageSchema,
  CompanyDetailSchema,
  CompanyPostingsPageSchema,
  ExploreSchema,
  LeaderboardsSchema,
  PaySchema,
  PostingDetailSchema,
  PulseSchema,
  RecentSchema,
} from "@tlda/shared";

const dir = new URL("./fixtures/", import.meta.url);
const load = (name: string): unknown => JSON.parse(readFileSync(new URL(name, dir), "utf8"));

/** Every fixture file must be listed here with the schema of the route it stands in for. */
interface Schema {
  safeParse(v: unknown): { success: boolean; error?: { issues: unknown[] } };
}
const SCHEMAS: Record<string, Schema> = {
  "pulse.json": PulseSchema,
  "pulse-empty.json": PulseSchema,
  "companies-search.json": CompaniesPageSchema,
  "companies-none.json": CompaniesPageSchema,
  "company-acme.json": CompanyDetailSchema,
  "company-fresh.json": CompanyDetailSchema,
  "company-queued.json": CompanyDetailSchema,
  "postings-open-1.json": CompanyPostingsPageSchema,
  "postings-open-2.json": CompanyPostingsPageSchema,
  "postings-closed.json": CompanyPostingsPageSchema,
  "postings-over-year.json": CompanyPostingsPageSchema,
  "postings-empty.json": CompanyPostingsPageSchema,
  "posting-repost.json": PostingDetailSchema,
  "posting-baseline.json": PostingDetailSchema,
  "posting-closed.json": PostingDetailSchema,
  "explore-all.json": ExploreSchema,
  "explore-role-software.json": ExploreSchema,
  "explore-state-wy.json": ExploreSchema,
  "explore-remote.json": ExploreSchema,
  "leaderboards.json": LeaderboardsSchema,
  "leaderboards-empty.json": LeaderboardsSchema,
  "leaderboards-sparse.json": LeaderboardsSchema,
  "pay-all.json": PaySchema,
  "pay-software-tx.json": PaySchema,
  "pay-design-wy.json": PaySchema,
  "recent.json": RecentSchema,
  "recent-empty.json": RecentSchema,
};

describe("API fixtures match the shared read-API schemas", () => {
  it("lists every fixture file", () => {
    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .sort();
    expect(files).toEqual(Object.keys(SCHEMAS).sort());
  });

  it.each(Object.entries(SCHEMAS))("%s", (name, schema) => {
    const r = schema.safeParse(load(name));
    expect(r.success ? [] : r.error?.issues).toEqual([]);
  });

  it("the paged fixtures chain: page 1 has a cursor, page 2 ends", () => {
    const p1 = CompanyPostingsPageSchema.parse(load("postings-open-1.json"));
    const p2 = CompanyPostingsPageSchema.parse(load("postings-open-2.json"));
    expect(p1.items).toHaveLength(50);
    expect(p1.next_cursor).not.toBeNull();
    expect(p2.next_cursor).toBeNull();
  });
});
