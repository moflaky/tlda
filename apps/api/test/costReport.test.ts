import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  buildReport,
  formatRate,
  formatReport,
  formatUsd,
  reportQueries,
  type Query,
} from "../scripts/costReport";

const MIGRATION = readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8");
const DAY = "2026-12-07";

function fixture(): Query {
  const db = new DatabaseSync(":memory:");
  db.exec(MIGRATION);
  db.exec(`
    INSERT INTO users (id, email, pass_expires_at, created_at) VALUES
      ('01AAAAAAAAAAAAAAAAAAAAAAAA', 'secret-a@example.test', NULL, '2026-12-01T00:00:00.000Z'),
      ('01BBBBBBBBBBBBBBBBBBBBBBBB', 'secret-b@example.test', '2027-02-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z');
    INSERT INTO spend (day, free_micros, paid_micros, calls, cache_hits) VALUES
      ('${DAY}', 1500, 12000, 4, 1), ('2026-12-06', 999999, 0, 9, 9);
    INSERT INTO usage (user_id, kind, period, count, cost_micros) VALUES
      ('01AAAAAAAAAAAAAAAAAAAAAAAA', 'decode', '${DAY}', 3, 1500),
      ('01BBBBBBBBBBBBBBBBBBBBBBBB', 'decode', '${DAY}', 1, 12000),
      ('01AAAAAAAAAAAAAAAAAAAAAAAA', 'decode', '2026-12-06', 5, 999999);
    INSERT INTO decodes (id, user_id, job_hash, company_key, job_url, source, title, company,
      analysis_json, ghost_json, ghost_level, model_analysis, status, status_updated_at, created_at) VALUES
      ('d1', '01AAAAAAAAAAAAAAAAAAAAAAAA', 'h', 'acme', 'u', 'other', 't', 'c', '{}', '{}', 'unknown', 'm', 'applied', '${DAY}T01:00:00.000Z', '${DAY}T01:00:00.000Z'),
      ('d2', '01BBBBBBBBBBBBBBBBBBBBBBBB', 'h', 'acme', 'u', 'other', 't', 'c', '{}', '{}', 'unknown', 'm', 'applied', '${DAY}T02:00:00.000Z', '${DAY}T02:00:00.000Z'),
      ('d3', '01BBBBBBBBBBBBBBBBBBBBBBBB', 'h', 'acme', 'u', 'other', 't', 'c', '{}', '{}', 'unknown', 'm', 'applied', '2026-12-06T02:00:00.000Z', '2026-12-06T02:00:00.000Z');
    INSERT INTO careers_checks (job_hash, company_key, status, checked_at) VALUES
      ('a', 'acme', 'found_open', '${DAY}T03:00:00.000Z'),
      ('b', 'acme', 'found_open', '${DAY}T04:00:00.000Z'),
      ('c', 'globex', 'no_board', '${DAY}T05:00:00.000Z'),
      ('d', 'globex', 'closed', '2026-12-06T05:00:00.000Z');
    INSERT INTO status_events (decode_id, status, via, at) VALUES
      ('d1', 'applied', 'apply_click_toast', '${DAY}T01:00:00.000Z'),
      ('d2', 'applied', 'copy_toast', '${DAY}T02:00:00.000Z'),
      ('d2', 'interviewing', 'manual', '${DAY}T03:00:00.000Z'),
      ('d3', 'applied', 'apply_click_toast', '2026-12-06T02:00:00.000Z');
  `);
  return (sql) => db.prepare(sql).all() as Record<string, unknown>[];
}

describe("buildReport", () => {
  const report = buildReport(DAY, fixture());

  it("aggregates only the requested day", () => {
    expect(report).toMatchObject({
      freeMicros: 1500,
      paidMicros: 12000,
      calls: 4,
      cacheHits: 1,
      decodes: 2,
      toastsAccepted: 2,
    });
    expect(report.careers).toEqual({
      found_open: 2,
      not_found: 0,
      closed: 0,
      no_board: 1,
      pending: 0,
    });
  });

  it("ranks users by spend and exposes only an id prefix and plan", () => {
    expect(report.topUsers).toEqual([
      { idPrefix: "01BBBBBB", plan: "pass", micros: 12000, decodes: 1 },
      { idPrefix: "01AAAAAA", plan: "free", micros: 1500, decodes: 3 },
    ]);
    expect(JSON.stringify(report)).not.toContain("example.test");
  });

  it("returns zeros for a day with no data", () => {
    const empty = buildReport("2020-01-01", fixture());
    expect(empty).toMatchObject({
      freeMicros: 0,
      paidMicros: 0,
      calls: 0,
      decodes: 0,
      topUsers: [],
    });
  });

  it("rejects a malformed day before building SQL", () => {
    expect(() => reportQueries("2026-12-07'; DROP TABLE users;--")).toThrow(/Invalid day/);
  });
});

describe("formatting", () => {
  it("formats integer micros as dollars without floats", () => {
    expect(formatUsd(0)).toBe("$0.000000");
    expect(formatUsd(1)).toBe("$0.000001");
    expect(formatUsd(1234)).toBe("$0.001234");
    expect(formatUsd(2_000_000)).toBe("$2.000000");
    expect(formatUsd(15_500_001)).toBe("$15.500001");
  });

  it("computes the cache hit rate over lookups", () => {
    expect(formatRate(0, 0)).toBe("n/a (no lookups)");
    expect(formatRate(1, 3)).toBe("25.0%");
    expect(formatRate(1, 2)).toBe("33.3%");
  });

  it("prints the full report, with toasts shown marked as not recorded", () => {
    const text = formatReport(buildReport(DAY, fixture()));
    expect(text).toContain("Spend, free        $0.001500 (1500 micros)");
    expect(text).toContain("Spend, paid        $0.012000 (12000 micros)");
    expect(text).toContain("Model calls        4");
    expect(text).toContain("Cache hit rate     20.0%");
    expect(text).toContain("Avg cost / decode  $0.006750 (6750 micros)");
    expect(text).toContain("found_open 2 | not_found 0 | closed 0 | no_board 1 | pending 0");
    expect(text).toContain("Toasts shown       n/a (not recorded in Phase 1)");
    expect(text).toContain("Toasts accepted    2");
    expect(text).toContain("01BBBBBB  pass");
  });

  it("does not divide by zero with no decodes", () => {
    expect(formatReport(buildReport("2020-01-01", fixture()))).toContain(
      "Avg cost / decode  n/a (no decodes)",
    );
  });
});
