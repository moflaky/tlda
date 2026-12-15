/**
 * `pnpm --filter api seed:synthetic`: fill the LOCAL D1 with a realistic-size synthetic market so the read
 * API can be measured (rows read per endpoint, see docs/pivot/LIMITS.md). Needs `db:migrate` and `seed:load`
 * first (the companies come from data/companies.json). Deterministic (fixed PRNG seed). Local only: it
 * opens the miniflare database through getPlatformProxy and never touches a remote.
 *
 * Writes about 150 open and 60 closed postings per company over the last 120 days (some reposts, some
 * baseline), then runs the rollup for the last 30 days. The data is invented; it is not a statement about
 * any real company.
 *
 * Options (all local):
 *   --companies=N   pad the companies table with synthetic `synth-N` companies up to N (scale checks)
 *   --open=M        mean open postings per company (default: uniform 40..260, mean 150; real boards average ~80)
 *   --persist=DIR   use a separate, empty local state directory (the migrations are applied to it first),
 *                   so a running dev server's database is untouched
 *   --measure-only  re-measure an already seeded database, seed nothing
 *   --measure       after seeding, print rows read/written by the nightly rollup and the hourly dispatch
 *   --flat-check    rollup reads must not grow with old closed history
 */
import { readdirSync, readFileSync } from "node:fs";
import { getPlatformProxy } from "wrangler";
import { rollupDay } from "../src/cron";
import { runDispatchCron } from "../src/crawl";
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

const persist = process.argv.find((a) => a.startsWith("--persist="))?.slice("--persist=".length);
const { env, dispose } = await getPlatformProxy<Env>({
  ...(persist ? { persist: { path: persist } } : {}),
  configPath: new URL("../wrangler.toml", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
});
try {
  const db = env.DB;

  const measure = async (now: number, companies: { length: number }) => {
    // Nightly rollup, one day, with D1's own counters (the local counter includes sort and CTE rows).
    const day = dayKey(new Date(now - DAY_MS));
    const weekly = await rollupDay(env, day, { latest: true, roleState: true });
    const night = await rollupDay(env, day, { latest: true, roleState: false });
    console.log(
      `measure: ${companies.length} companies, nightly rollup (no role_state) rows read ${night.rowsRead}, written ${night.rowsWritten}; weekly day (with role_state) rows read ${weekly.rowsRead}, written ${weekly.rowsWritten}`,
    );
    // Hourly dispatch: wrap the binding so every statement reports its meta counters.
    let reads = 0;
    let writes = 0;
    const tally = (m: unknown) => {
      const x = m as { rows_read?: number; rows_written?: number } | undefined;
      reads += x?.rows_read ?? 0;
      writes += x?.rows_written ?? 0;
    };
    const wrap = (st: D1PreparedStatement): D1PreparedStatement =>
      ({
        bind: (...a: unknown[]) => wrap(st.bind(...a)),
        first: async (col?: string) => {
          const r = await st.all();
          tally(r.meta);
          const row = (r.results[0] ?? null) as Record<string, unknown> | null;
          return col ? (row?.[col] ?? null) : row;
        },
        all: async () => {
          const r = await st.all();
          tally(r.meta);
          return r;
        },
        run: async () => {
          const r = await st.run();
          tally(r.meta);
          return r;
        },
      }) as unknown as D1PreparedStatement;
    const counted = {
      prepare: (sql: string) => wrap(env.DB.prepare(sql)),
      batch: async (xs: D1PreparedStatement[]) => {
        const rs = await env.DB.batch(xs);
        for (const r of rs) tally(r.meta);
        return rs;
      },
    } as unknown as D1Database;
    let sent = 0;
    const queue = {
      sendBatch: async (m: unknown[]) => void (sent += m.length),
    } as unknown as Env["CRAWL_QUEUE"];
    // Mark half of the companies as never crawled so the first-crawl path runs too.
    await db.prepare("UPDATE companies SET first_ok_at = NULL WHERE id % 2 = 0").run();
    const d = await runDispatchCron({ ...env, DB: counted, CRAWL_QUEUE: queue }, new Date(now));
    console.log(
      `measure: hourly dispatch (+ recent feed) sent ${sent} messages, rows read ${reads}, written ${writes}, dispatched ${d.dispatched}`,
    );
  };

  if (persist) {
    const have = await db
      .prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'companies'")
      .first<{ n: number }>();
    if (!have?.n) {
      const dir = new URL("../migrations/", import.meta.url);
      for (const f of readdirSync(dir)
        .filter((x) => x.endsWith(".sql"))
        .sort()) {
        // D1 `exec` runs one statement per line; migration files are multi-line, so split on ";" at line ends.
        const sql = readFileSync(new URL(f, dir), "utf8").replace(/--[^\n]*/g, ""); // no string holds "--"
        for (const stmt of sql.split(/;\s*\n/)) {
          const clean = stmt.trim();
          if (clean) await db.prepare(clean).run();
        }
      }
    }
  }
  if (process.argv.includes("--measure-only")) {
    // Re-measure an already seeded database (for example after changing the rollup SQL), seeding nothing.
    const n = (await db.prepare("SELECT COUNT(*) AS n FROM companies").first<{ n: number }>())!.n;
    await measure(Date.now(), { length: n });
    await dispose();
    process.exit(0);
  }
  const arg = (name: string): number | null => {
    const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
    return hit ? Number(hit.split("=")[1]) : null;
  };
  const wantCompanies = arg("companies");
  const openMean = arg("open");
  if (wantCompanies) {
    const have = (await db.prepare("SELECT COUNT(*) AS n FROM companies").first<{ n: number }>())!
      .n;
    const ats = ["greenhouse", "lever", "ashby"] as const;
    for (let i = have; i < wantCompanies; i++) {
      await db
        .prepare(
          "INSERT OR IGNORE INTO companies (slug, name, domain, ats, board_token, added_at) VALUES (?1, ?2, ?3, ?4, ?1, ?5)",
        )
        .bind(
          `synth-${i}`,
          `Synthetic ${i}`,
          `synth-${i}.example`,
          ats[i % 3],
          new Date().toISOString(),
        )
        .run();
    }
  }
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
    const open =
      openMean === null
        ? 40 + Math.floor(rnd() * 220)
        : Math.round(openMean * (0.25 + 1.5 * rnd()));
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

  if (process.argv.includes("--measure")) await measure(now, companies);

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
