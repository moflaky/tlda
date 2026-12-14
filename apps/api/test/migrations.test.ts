import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { HttpError } from "../src/lib/errors";
import { createTestDb } from "./helpers/db";

const { db, dispose } = createTestDb();
afterAll(() => dispose());

describe("0003_index", () => {
  it("leaves the index tables and the rate limiter", async () => {
    const { results } = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual([
      "companies",
      "crawl_runs",
      "posting_events",
      "postings",
      "rate_buckets",
    ]);
  });
  it("keeps the postings indexes to the two the design allows", async () => {
    const { results } = await db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'postings' AND sql IS NOT NULL",
      )
      .all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual(["idx_postings_company_closed"]);
  });
  it("enforces one posting per (company, ats_job_id)", async () => {
    await db.exec(
      "INSERT INTO companies (slug, name, ats, board_token, added_at) VALUES ('a','A','lever','a','2026-12-01')",
    );
    const ins =
      "INSERT INTO postings (company_id, ats_job_id, title, title_norm, url, change_hash, first_seen_at) VALUES (1,'x','T','t','u','h','2026-12-01')";
    await db.exec(ins);
    await expect(db.exec(ins)).rejects.toThrow();
  });
});

describe("error handling", () => {
  it("maps a thrown HttpError to the error body", async () => {
    const app = createApp();
    app.get("/v1/boom", () => {
      throw new HttpError("rate_limited", "Slow down", 429, "2026-12-07T10:01:00.000Z");
    });
    const res = await app.request("/v1/boom");
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: { code: "rate_limited", message: "Slow down", resetsAt: "2026-12-07T10:01:00.000Z" },
    });
  });
});
