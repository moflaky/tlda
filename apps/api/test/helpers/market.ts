/**
 * A small hand-computed market, used by the rollup and read API tests. Rolled up for 2026-12-10
 * (at = 2026-12-11T00:30Z); every expected number is derived by hand in test/rollup.test.ts.
 */
export const DAY = "2026-12-10";
export const AFTER = "2026-12-11T00:30:00.000Z";
/** "Now" for the API tests: just after the rollup. */
export const API_NOW = "2026-12-11T01:00:00.000Z";

interface P {
  id: number;
  co: 1 | 2;
  title: string;
  role: string;
  state: string | null;
  remote: 0 | 1 | null;
  seen: string;
  baseline?: 0 | 1;
  posted?: string | null;
  closed?: string | null;
  repostOf?: number | null;
  /** USD cents per year, min and max. */
  pay?: [number, number] | null;
}

const M = 1_000_000;
export const POSTINGS: P[] = [
  {
    id: 1,
    co: 1,
    title: "Backend Engineer",
    role: "software",
    state: "CA",
    remote: 0,
    seen: "2026-11-30T09:00:00.000Z",
    pay: [10 * M, 12 * M],
  },
  {
    id: 2,
    co: 1,
    title: "Frontend Engineer",
    role: "software",
    state: "CA",
    remote: 1,
    seen: "2026-12-05T09:00:00.000Z",
    pay: [8 * M, 10 * M],
  },
  {
    id: 3,
    co: 1,
    title: "Platform Engineer",
    role: "software",
    state: "NY",
    remote: 0,
    seen: "2026-12-08T09:00:00.000Z",
    pay: [12 * M, 14 * M],
  },
  {
    id: 4,
    co: 1,
    title: "Designer",
    role: "design",
    state: null,
    remote: null,
    seen: "2026-12-01T09:00:00.000Z",
    baseline: 1,
  },
  {
    id: 5,
    co: 1,
    title: "Senior Designer",
    role: "design",
    state: "CA",
    remote: null,
    seen: "2026-12-01T09:00:00.000Z",
    baseline: 1,
    posted: "2026-11-20T10:00:00-05:00",
  },
  {
    id: 6,
    co: 1,
    title: "Backend Engineer II",
    role: "software",
    state: "CA",
    remote: 0,
    seen: "2026-12-02T09:00:00.000Z",
    closed: "2026-12-10T05:00:00.000Z",
  },
  {
    id: 7,
    co: 1,
    title: "Backend Engineer II",
    role: "software",
    state: "CA",
    remote: 0,
    seen: "2026-12-10T03:00:00.000Z",
    repostOf: 6,
    pay: [9 * M, 11 * M],
  },
  {
    id: 8,
    co: 1,
    title: "Old Engineer",
    role: "software",
    state: "CA",
    remote: 0,
    seen: "2026-12-01T09:00:00.000Z",
    closed: "2026-12-09T05:00:00.000Z",
  },
  {
    id: 9,
    co: 1,
    title: "Future Engineer",
    role: "software",
    state: "CA",
    remote: 0,
    seen: "2026-12-11T00:10:00.000Z",
  },
  {
    id: 10,
    co: 2,
    title: "Engineer <1> & Co",
    role: "software",
    state: "NY",
    remote: 0,
    seen: "2026-12-06T09:00:00.000Z",
    pay: [6 * M, 8 * M],
  },
  {
    id: 11,
    co: 2,
    title: "Engineer II",
    role: "software",
    state: "NY",
    remote: 0,
    seen: "2026-12-06T09:00:00.000Z",
    pay: [4 * M, 6 * M],
  },
  {
    id: 12,
    co: 2,
    title: "Account Executive",
    role: "sales",
    state: "NY",
    remote: 0,
    seen: "2026-12-06T09:00:00.000Z",
  },
];

export async function seedMarket(db: D1Database): Promise<void> {
  await db.exec("PRAGMA foreign_keys = OFF");
  for (const t of [
    "company_daily",
    "market_daily",
    "meta",
    "posting_events",
    "postings",
    "crawl_runs",
    "companies",
  ])
    await db.exec(`DELETE FROM ${t}`);
  await db.exec("PRAGMA foreign_keys = ON");
  const run = (sql: string, ...p: unknown[]) =>
    db
      .prepare(sql)
      .bind(...p)
      .run();
  await run(
    `INSERT INTO companies (id, slug, name, domain, ats, board_token, added_at, last_ok_at, last_status, open_count)
     VALUES (1, 'acme', 'Acme', 'acme.test', 'greenhouse', 'acme', '2026-11-01T00:00:00.000Z', '2026-12-10T12:00:00.000Z', 'ok', 6),
            (2, 'bolt', 'Bolt', 'bolt.test', 'lever', 'bolt', '2026-11-01T00:00:00.000Z', '2026-12-10T12:00:00.000Z', 'ok', 3)`,
  );
  for (const p of POSTINGS) {
    await run(
      `INSERT INTO postings (id, company_id, ats_job_id, title, title_norm, url, change_hash, first_seen_at, baseline,
         posted_at, closed_at, repost_of_id, role, state, remote, location_raw,
         salary_min, salary_max, salary_currency, salary_period, salary_source)
       VALUES (?, ?, ?, ?, lower(?), ?, 'h', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p.id,
      p.co,
      `j${p.id}`,
      p.title,
      p.title,
      `https://jobs.test/${p.id}`,
      p.seen,
      p.baseline ?? 0,
      p.posted ?? null,
      p.closed ?? null,
      p.repostOf ?? null,
      p.role,
      p.state,
      p.remote,
      p.state ? `Somewhere, ${p.state}` : null,
      p.pay?.[0] ?? null,
      p.pay?.[1] ?? null,
      p.pay ? "USD" : null,
      p.pay ? "year" : null,
      p.pay ? "structured" : "none",
    );
  }
  const ev = (posting: number, kind: string, at: string, detail: string | null = null) =>
    run(
      "INSERT INTO posting_events (posting_id, kind, at, detail_json) VALUES (?, ?, ?, ?)",
      posting,
      kind,
      at,
      detail,
    );
  await ev(2, "opened", "2026-12-05T09:00:00.000Z");
  await ev(6, "opened", "2026-12-02T09:00:00.000Z");
  await ev(6, "closed", "2026-12-10T05:00:00.000Z");
  await ev(
    7,
    "reposted",
    "2026-12-10T03:00:00.000Z",
    JSON.stringify({ previous_id: 6, days_since_close: 0 }),
  );
  await ev(3, "edited", "2026-12-09T09:00:00.000Z", JSON.stringify({ fields: ["title"] }));
  await ev(10, "opened", "2026-12-06T09:00:00.000Z");
}
