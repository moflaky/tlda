import { afterAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseSeed, seedSql } from "../../src/crawl";
import { createTestDb } from "../helpers/db";

const { db, dispose } = createTestDb();
afterAll(() => dispose());

const seed = JSON.parse(
  readFileSync(new URL("../fixtures/companies.sample.json", import.meta.url), "utf8"),
) as unknown;

describe("seed loader", () => {
  it("parses a valid file", () => {
    const { companies, errors } = parseSeed(seed);
    expect(errors).toEqual([]);
    expect(companies.map((c) => c.slug)).toEqual(["stripe", "palantir", "ramp", "o-brien-co"]);
  });

  it("reports bad entries and duplicates without dropping the good ones", () => {
    const { companies, errors } = parseSeed([
      { slug: "a", name: "A", domain: "a.com", ats: "lever", board_token: "a" },
      { slug: "a", name: "A2", domain: "a.com", ats: "lever", board_token: "a2" },
      { slug: "b", name: "B", domain: "b.com", ats: "lever", board_token: "a" },
      { slug: "c", name: "C", domain: "c.com", ats: "workday", board_token: "c" },
      "junk",
    ]);
    expect(companies.map((c) => c.slug)).toEqual(["a"]);
    expect(errors).toHaveLength(4);
    expect(errors[0]).toContain("duplicate slug");
    expect(errors[1]).toContain("duplicate board");
    expect(parseSeed({}).errors).toEqual(["seed file is not an array"]);
  });

  it("generates SQL that upserts idempotently and escapes quotes", async () => {
    const { companies } = parseSeed(seed);
    const sql = seedSql(companies, "2026-12-13T00:00:00.000Z");
    await db.exec(sql);
    await db.exec(sql); // again: no duplicates, no error
    const rows = (
      await db
        .prepare("SELECT slug, name, ats, board_token, retired_at FROM companies ORDER BY id")
        .all<{ slug: string; name: string }>()
    ).results;
    expect(rows).toHaveLength(4);
    expect(rows[3]).toMatchObject({ slug: "o-brien-co", name: "O'Brien & Co" });
  });

  it("a re-seed updates names but keeps crawl state and retirement", async () => {
    await db.exec(
      "UPDATE companies SET retired_at = '2026-12-05', last_status = 'missing' WHERE slug = 'ramp'",
    );
    const { companies } = parseSeed(seed);
    companies[2] = { ...companies[2]!, name: "Ramp Financial" };
    await db.exec(seedSql(companies, "2026-12-14T00:00:00.000Z"));
    expect(
      await db
        .prepare(
          "SELECT name, retired_at, last_status, added_at FROM companies WHERE slug = 'ramp'",
        )
        .first(),
    ).toEqual({
      name: "Ramp Financial",
      retired_at: "2026-12-05",
      last_status: "missing",
      added_at: "2026-12-13T00:00:00.000Z",
    });
  });

  it("splits large lists into several statements", () => {
    const many = Array.from({ length: 120 }, (_, i) => ({
      slug: `s${i}`,
      name: `S${i}`,
      domain: "x.com",
      ats: "ashby" as const,
      board_token: `s${i}`,
    }));
    expect(seedSql(many, "2026-12-13").match(/INSERT INTO companies/g)).toHaveLength(3);
  });
});
