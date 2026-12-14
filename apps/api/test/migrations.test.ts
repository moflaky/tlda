import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { HttpError } from "../src/lib/errors";
import { createTestDb } from "./helpers/db";

const { db, dispose } = createTestDb();
afterAll(() => dispose());

describe("0002_drop_paid", () => {
  it("leaves only the tables the index still reads", async () => {
    const { results } = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual([
      "careers_checks",
      "company_boards",
      "job_sightings",
      "jobs",
      "rate_buckets",
    ]);
  });
  it("renames jobs.decode_count to seen_count", async () => {
    const { results } = await db.prepare("PRAGMA table_info(jobs)").all<{ name: string }>();
    const cols = results.map((r) => r.name);
    expect(cols).toContain("seen_count");
    expect(cols).not.toContain("decode_count");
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
