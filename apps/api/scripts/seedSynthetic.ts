/**
 * `pnpm --filter api seed:synthetic`: fill the LOCAL D1 with a realistic-size synthetic market so the read
 * API can be measured (rows read per endpoint, see docs/pivot/LIMITS.md). Needs `db:migrate` and `seed:load`
 * first (the companies come from data/companies.json). Deterministic (fixed PRNG seed). Local only: it
 * opens the miniflare database through getPlatformProxy and never touches a remote.
 *
 * Writes about 150 open and 60 closed postings per company over the last 120 days (some reposts, some
 * baseline), then runs the rollup for the last 30 days. The data is invented; it is not a statement about
 * any real company.
 */
import { getPlatformProxy } from "wrangler";
import { rollupDay } from "../src/cron";
import { deriveFields } from "../src/lib/derive";
import { dayKey } from "../src/lib/time";
import type { Env } from "../src/env";

const DAY_MS = 86_400_000;
const BOARD_ROOT = {
  greenhouse: "https://job-boards.greenhouse.io",
  lever: "https://jobs.lever.co",
  ashby: "https://jobs.ashbyhq.com",
} as const;
let s = 123456789;
const rnd = () => {
  s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
  return s / 2 ** 32;
};
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;

const TITLES = [
  "Software Engineer",
  "Senior Software Engineer",
  "Staff Software Engineer",
  "Backend Engineer",
  "Frontend Engineer",
  "Data Engineer",
  "Data Scientist",
  "Machine Learning Engineer",
  "Site Reliability Engineer",
  "Security Engineer",
  "iOS Engineer",
  "Product Designer",
  "Product Manager",
  "Senior Product Manager",
  "Account Executive",
  "Sales Development Representative",
  "Product Marketing Manager",
  "Customer Success Manager",
  "Support Engineer",
  "Program Manager",
  "Financial Analyst",
  "Technical Recruiter",
  "Corporate Counsel",
  "Engineering Manager",
  "Solutions Engineer",
  "Business Operations Manager",
];
const LOCATIONS = [
  "San Francisco, CA",
  "New York, NY",
  "Remote - US",
  "Seattle, WA",
  "Austin, TX",
  "Boston, MA",
  "Denver, CO",
  "Chicago, IL",
  "Remote",
  "London, United Kingdom",
  "Los Angeles, CA",
  "Atlanta, GA",
];

interface Row {
  company_id: number;
  ats_job_id: string;
  title: string;
  title_norm: string;
  location_raw: string;
  location_norm: string;
  remote: number;
  role: string;
  city: string | null;
  state: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: string | null;
  salary_source: string;
  url: string;
  change_hash: string;
  posted_at: string | null;
  first_seen_at: string;
  closed_at: string | null;
  baseline: number;
}

const { env, dispose } = await getPlatformProxy<Env>({
  configPath: new URL("../wrangler.toml", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
});
try {
  const db = env.DB;
  const { results: companies } = await db
    .prepare("SELECT id, ats, board_token FROM companies ORDER BY id")
    .all<{
      id: number;
      ats: string;
      board_token: string;
    }>();
  if (companies.length === 0)
    throw new Error("no companies: run `pnpm --filter api seed:load` first");
  await db.prepare("DELETE FROM posting_events").run();
  await db.prepare("DELETE FROM company_daily").run();
  await db.prepare("DELETE FROM market_daily").run();
  await db.prepare("DELETE FROM meta").run();
  await db.prepare("DELETE FROM postings").run();

  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  let batch: Row[] = [];
  let total = 0;
  const flush = async () => {
    if (!batch.length) return;
    const cols = Object.keys(batch[0]!);
    await db
      .prepare(
        `INSERT INTO postings (${cols.join(", ")}) SELECT ${cols.map((c) => `json_extract(value, '$.${c}')`).join(", ")} FROM json_each(?1)`,
      )
      .bind(JSON.stringify(batch))
      .run();
    total += batch.length;
    batch = [];
  };

  for (const { id, ats, board_token } of companies) {
    // Sample postings link to the company's real public board, not a made-up job page.
    const board = BOARD_ROOT[ats as keyof typeof BOARD_ROOT] ?? BOARD_ROOT.greenhouse;
    const open = 40 + Math.floor(rnd() * 220);
    const closed = Math.floor(open * 0.4);
    for (let i = 0; i < open + closed; i++) {
      const isClosed = i >= open;
      const title = pick(TITLES);
      const loc = pick(LOCATIONS);
      const seen = now - Math.floor(rnd() * 120) * DAY_MS - Math.floor(rnd() * DAY_MS);
      const baseline = rnd() < 0.3 ? 1 : 0;
      const d = deriveFields(title.toLowerCase(), loc);
      const pay = rnd() < 0.4;
      const min = pay ? (60 + Math.floor(rnd() * 140)) * 1_000_00 : null;
      batch.push({
        company_id: id,
        ats_job_id: `s${i}`,
        title,
        title_norm: title.toLowerCase(),
        location_raw: loc,
        location_norm: loc.toLowerCase(),
        remote: loc.startsWith("Remote") ? 1 : 0,
        role: d.role,
        city: d.city,
        state: d.state,
        salary_min: min,
        salary_max: min === null ? null : min + 30 * 1_000_00,
        salary_currency: pay ? "USD" : null,
        salary_period: pay ? "year" : null,
        salary_source: pay ? "structured" : "none",
        url: `${board}/${board_token}`,
        change_hash: "synthetic",
        posted_at: baseline && rnd() < 0.6 ? iso(seen - Math.floor(rnd() * 90) * DAY_MS) : null,
        first_seen_at: iso(seen),
        closed_at: isClosed ? iso(Math.min(now, seen + Math.floor(rnd() * 60 + 1) * DAY_MS)) : null,
        baseline,
      });
      if (batch.length >= 400) await flush();
    }
  }
  await flush();
  // A few reposts and events, so /v1/postings and the feeds have something to show.
  await db
    .prepare(
      `UPDATE postings SET repost_of_id = id - 1 WHERE id % 97 = 0 AND id > 1 AND company_id = (SELECT company_id FROM postings p2 WHERE p2.id = postings.id - 1)`,
    )
    .run();
  await db
    .prepare(
      `INSERT INTO posting_events (posting_id, kind, at) SELECT id, 'opened', first_seen_at FROM postings WHERE baseline = 0`,
    )
    .run();
  await db
    .prepare(
      `INSERT INTO posting_events (posting_id, kind, at) SELECT id, 'closed', closed_at FROM postings WHERE closed_at IS NOT NULL`,
    )
    .run();
  await db
    .prepare(
      `UPDATE companies SET open_count = (SELECT COUNT(*) FROM postings p WHERE p.company_id = companies.id AND p.closed_at IS NULL), last_ok_at = '${iso(now)}', last_status = 'ok'`,
    )
    .run();

  const today = dayKey(new Date(now));
  for (let back = 30; back >= 1; back--) {
    const day = dayKey(new Date(now - back * DAY_MS));
    await rollupDay(env, day, { latest: back === 1 });
  }
  console.log(
    `seeded ${total} postings for ${companies.length} companies; rolled up the 30 days before ${today}`,
  );

  if (process.argv.includes("--flat-check")) {
    // Rollup reads must follow the open inventory, not the closed history: add 100k old closed postings, re-measure.
    const day = dayKey(new Date(now - DAY_MS));
    const before = await rollupDay(env, day, { latest: true });
    await db
      .prepare(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 100000)
         INSERT INTO postings (company_id, ats_job_id, title, title_norm, url, change_hash, first_seen_at, closed_at, role, state, remote)
         SELECT 1 + i % ${companies.length}, 'old' || i, 'T', 't', 'u', 'h', '2020-01-01T00:00:00.000Z', '2020-03-01T00:00:00.000Z', 'software', 'CA', 0 FROM n`,
      )
      .run();
    const after = await rollupDay(env, day, { latest: true });
    console.log(
      `flat-check: rollup rows read ${before.rowsRead} before, ${after.rowsRead} after +100k closed`,
    );
    if (after.rowsRead > before.rowsRead * 1.02)
      throw new Error("rollup reads grew with closed history");
  }
} finally {
  await dispose();
}
