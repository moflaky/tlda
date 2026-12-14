import { afterAll, describe, expect, it } from "vitest";
import { backfillDerived, deriveFields } from "../src/lib/derive";
import { createTestDb } from "./helpers/db";

const { db, dispose } = createTestDb();
afterAll(() => dispose());

describe("deriveFields", () => {
  it("matches the crawler: role from the title, city and state from one US location", () => {
    expect(
      deriveFields("senior software engineer", "San Francisco, California, United States"),
    ).toEqual({
      role: "software",
      city: "san francisco",
      state: "CA",
    });
    expect(deriveFields("account executive", "Remote - US")).toEqual({
      role: "sales",
      city: null,
      state: null,
    });
    expect(deriveFields("barista", null)).toEqual({ role: "other", city: null, state: null });
  });
});

describe("backfillDerived", () => {
  async function seed(n: number) {
    await db.exec(
      "INSERT OR IGNORE INTO companies (id, slug, name, ats, board_token, added_at) VALUES (1, 'a', 'A', 'lever', 'a', '2026-12-01')",
    );
    for (let i = 0; i < n; i++)
      await db
        .prepare(
          `INSERT INTO postings (company_id, ats_job_id, title, title_norm, location_raw, url, change_hash, first_seen_at)
           VALUES (1, ?, 'T', ?, ?, 'u', 'h', '2026-12-01')`,
        )
        .bind(`j${i}`, i % 2 ? "product designer" : "data engineer", i % 3 ? "Austin, TX" : null)
        .run();
  }

  it("fills every row written before the migration, in batches, and is safe to re-run", async () => {
    await seed(7);
    expect(await backfillDerived(db, 3)).toBe(7);
    const { results } = await db
      .prepare("SELECT ats_job_id, role, city, state FROM postings ORDER BY id")
      .all<{ ats_job_id: string; role: string; city: string | null; state: string | null }>();
    expect(results.map((r) => r.role)).toEqual([
      "data",
      "design",
      "data",
      "design",
      "data",
      "design",
      "data",
    ]);
    expect(results[0]).toMatchObject({ city: null, state: null }); // i = 0: no location
    expect(results[1]).toMatchObject({ city: "austin", state: "TX" });
    expect(await backfillDerived(db, 3)).toBe(0);
  });

  it("leaves rows that already have a role alone", async () => {
    await db.exec("UPDATE postings SET role = 'legal', state = 'ZZ' WHERE ats_job_id = 'j1'");
    await db.exec("UPDATE postings SET role = NULL WHERE ats_job_id = 'j2'");
    expect(await backfillDerived(db)).toBe(1);
    const j1 = await db
      .prepare("SELECT role, state FROM postings WHERE ats_job_id = 'j1'")
      .first<{ role: string; state: string }>();
    expect(j1).toEqual({ role: "legal", state: "ZZ" });
  });
});
