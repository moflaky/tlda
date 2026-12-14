/**
 * `pnpm --filter api crawl:dry -- --limit 20 [--include slug,slug] [--capped]`
 * LIVE and manual, never in CI. Crawls real public boards from data/companies.json into the LOCAL D1 by
 * calling the same crawlCompany() the queue consumer uses, with the real fetch. Polite: at most 4 boards
 * in flight, one detail call at a time per board, 250 ms minimum gap per host, generic User-Agent.
 *
 * By default the body-size guard is lifted so every board's size and parse time is measured; the table
 * says which boards would be `too_large` at the configured CRAWL.maxBoardBytes. `--capped` applies it.
 * Timings are from this machine (Node), a proxy for Workers CPU time, not the same thing.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { getPlatformProxy } from "wrangler";
import { CRAWL, type SeedCompany } from "@tlda/shared";
import {
  COMPANY_COLUMNS,
  NO_SALARY,
  crawlCompany,
  diffBoard,
  parseSeed,
  type CompanyRow,
} from "../src/crawl";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const limit = Number(flag("limit") ?? 20);
const include = (flag("include") ?? "").split(",").filter(Boolean);
const capped = args.includes("--capped");
/** `--offline`: no network at all, reuse the bodies saved by the last live run. */
const offline = args.includes("--offline");
const cacheFile = new URL("../.wrangler/tmp/dry-cache.json", import.meta.url);
if (!Number.isInteger(limit) || limit < 1) throw new Error("--limit must be a positive integer");

const seed = parseSeed(
  JSON.parse(readFileSync(new URL("../../../data/companies.json", import.meta.url), "utf8")),
);
if (seed.errors.length) throw new Error(seed.errors.join("\n"));

/** ~half Greenhouse, ~30% Ashby, ~20% Lever (the seed's own mix is 60/32/8, so Lever is over-sampled). */
function pick(all: SeedCompany[], n: number): SeedCompany[] {
  const chosen: SeedCompany[] = [];
  const add = (c?: SeedCompany) => c && !chosen.includes(c) && chosen.length < n && chosen.push(c);
  for (const slug of include) add(all.find((c) => c.slug === slug));
  const by = (ats: string) => all.filter((c) => c.ats === ats && !chosen.includes(c));
  const want = { lever: Math.round(n * 0.2), ashby: Math.round(n * 0.3) };
  const spread = (list: SeedCompany[], k: number) => {
    const step = Math.max(1, Math.floor(list.length / Math.max(1, k)));
    for (let i = 0, got = 0; i < list.length && got < k; i += step, got++) add(list[i]);
  };
  spread(by("lever"), want.lever);
  spread(by("ashby"), want.ashby);
  spread(by("greenhouse"), n - chosen.length);
  for (const c of all) add(c);
  return chosen;
}

const hostGate = new Map<string, Promise<void>>();
const polite: typeof fetch = async (input, init) => {
  const host = new URL(String(input)).host;
  const prev = hostGate.get(host) ?? Promise.resolve();
  const gate = prev.then(() => new Promise<void>((r) => setTimeout(r, 250)));
  hostGate.set(host, gate);
  await prev;
  return fetch(input, init);
};

const pct = (xs: number[], p: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]!;
};
const kb = (b: number) => (b / 1024).toFixed(0).padStart(6);
const ms = (v: number) => v.toFixed(1).padStart(7);

/** Diff 60 synthetic jobs once so regex compilation and JIT warm-up do not land on the first board. */
function warmUp(): number {
  const jobs = Array.from({ length: 60 }, (_, i) => ({
    id: String(i),
    title: `Sr. Engineer ${i} (R${10000 + i})`,
    department: "Eng",
    locationRaw: i % 2 ? "San Francisco, CA" : "Remote - US",
    employmentType: "Full-time",
    url: "https://x.test",
    postedAt: null,
    remoteHint: null,
    salary: NO_SALARY,
    salaryText: "Pay $100,000 - $120,000 per year",
  }));
  const t0 = performance.now();
  diffBoard({ existing: [], fetched: jobs, now: new Date(), baselineCrawl: true, ats: "lever" });
  return performance.now() - t0;
}

async function main() {
  console.log(
    `cold diff of 60 synthetic jobs: ${warmUp().toFixed(1)} ms (warm: ${warmUp().toFixed(1)} ms)`,
  );
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: new URL("../wrangler.toml", import.meta.url).pathname.replace(
      /^\/([A-Za-z]:)/,
      "$1",
    ),
  });
  const db = proxy.env.DB;
  try {
    const has = await db.prepare("SELECT name FROM sqlite_master WHERE name = 'companies'").first();
    if (!has)
      throw new Error("local D1 has no companies table: run `pnpm --filter api db:migrate` first");

    const chosen = pick(seed.companies, limit);
    const at = new Date().toISOString();
    await db.batch(
      chosen.map((c) =>
        db
          .prepare(
            `INSERT INTO companies (slug, name, domain, ats, board_token, added_at) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(slug) DO UPDATE SET name = excluded.name, domain = excluded.domain`,
          )
          .bind(c.slug, c.name, c.domain, c.ats, c.board_token, at),
      ),
    );
    const run = await db
      .prepare(
        "INSERT INTO crawl_runs (started_at, companies_dispatched, notes) VALUES (?, ?, 'crawl:dry') RETURNING id",
      )
      .bind(at, chosen.length)
      .first<{ id: number }>();

    type Row = {
      slug: string;
      ats: string;
      status: string;
      bytes: number;
      jobs: number;
      parseMs: number;
      parseDiffMs: number;
      rows: number;
      details: number;
      wallMs: number;
    };
    // Pass 1 is live. Every response is kept in memory so pass 2 can re-crawl the same boards with no network:
    // that is the steady-state case (an unchanged board), and it should write almost nothing.
    const cache = new Map<string, { status: number; text: string }>(
      offline && existsSync(cacheFile)
        ? (JSON.parse(readFileSync(cacheFile, "utf8")) as [
            string,
            { status: number; text: string },
          ][])
        : [],
    );
    const recording: typeof fetch = async (input, init) => {
      const res = await polite(input, init);
      const text = await res.text();
      cache.set(String(input), { status: res.status, text });
      return new Response(text, { status: res.status });
    };
    const replay: typeof fetch = async (input) => {
      const hit = cache.get(String(input));
      return hit
        ? new Response(hit.text, { status: hit.status })
        : new Response("{}", { status: 404 });
    };

    const crawlAll = async (label: string, fetchImpl: typeof fetch, concurrency: number) => {
      console.log(`\n== ${label} ==`);
      const out: Row[] = [];
      let next = 0;
      const worker = async () => {
        while (next < chosen.length) {
          const c = chosen[next++]!;
          const company = await db
            .prepare(`SELECT ${COMPANY_COLUMNS} FROM companies WHERE slug = ?`)
            .bind(c.slug)
            .first<CompanyRow>();
          const t0 = performance.now();
          const r = await crawlCompany(
            {
              db,
              fetch: fetchImpl,
              now: () => new Date(),
              signal: () => AbortSignal.timeout(CRAWL.fetchTimeoutMs * 2),
              maxBytes: capped ? CRAWL.maxBoardBytes : 200_000_000,
              maxJobs: capped ? CRAWL.maxBoardJobs : 1_000_000,
              detailConcurrency: 1,
            },
            company!,
            run!.id,
            { finalAttempt: true },
          );
          const row: Row = {
            slug: c.slug,
            ats: c.ats,
            status: r.status,
            bytes: r.stats.bytes,
            jobs: r.stats.jobs,
            parseMs: r.stats.parseMs,
            parseDiffMs: r.stats.parseDiffMs,
            rows: r.stats.rowsWritten,
            details: r.stats.detailFetches,
            wallMs: performance.now() - t0,
          };
          out.push(row);
          console.log(
            `${row.ats.padEnd(10)} ${row.slug.padEnd(24)} ${row.status.padEnd(9)} ${kb(row.bytes)} KB ${String(row.jobs).padStart(5)} jobs  parse ${ms(row.parseMs)} ms  parse+diff ${ms(row.parseDiffMs)} ms  rows ${String(row.rows).padStart(5)}  details ${row.details}`,
          );
        }
      };
      await Promise.all(Array.from({ length: concurrency }, worker));

      console.log(`per ATS (Node timings are a proxy for Workers CPU)`);
      for (const ats of ["greenhouse", "lever", "ashby"]) {
        const rs = out.filter((r) => r.ats === ats && r.bytes > 0);
        if (!rs.length) continue;
        const b = rs.map((r) => r.bytes);
        const p = rs.map((r) => r.parseMs);
        const d = rs.map((r) => r.parseDiffMs);
        const w = rs.map((r) => r.rows);
        console.log(
          `${ats.padEnd(10)} n=${rs.length}  bytes med ${kb(pct(b, 50))} / p95 ${kb(pct(b, 95))} / max ${kb(Math.max(...b))} KB  parse med ${pct(p, 50).toFixed(1)} / p95 ${pct(p, 95).toFixed(1)} ms  parse+diff med ${pct(d, 50).toFixed(1)} / p95 ${pct(d, 95).toFixed(1)} ms  rows med ${pct(w, 50)} / p95 ${pct(w, 95)}`,
        );
      }
      const ok = out.filter((r) => r.status === "ok");
      console.log(
        `boards ${out.length}  ok ${ok.length}  missing ${out.filter((r) => r.status === "missing").length}  error ${out.filter((r) => r.status === "error").length}  too_large ${out.filter((r) => r.status === "too_large").length}  over cap (${CRAWL.maxBoardBytes} chars or ${CRAWL.maxBoardJobs} jobs) ${out.filter((r) => r.bytes > CRAWL.maxBoardBytes || r.jobs > CRAWL.maxBoardJobs).length}  jobs ${out.reduce((s, r) => s + r.jobs, 0)}  D1 rows written ${out.reduce((s, r) => s + r.rows, 0)}`,
      );
      return out;
    };

    await crawlAll(
      offline
        ? "pass 1: saved bodies, first crawl (baseline)"
        : "pass 1: live, first crawl (baseline)",
      offline ? replay : recording,
      4,
    );
    if (!offline) {
      mkdirSync(new URL("../.wrangler/tmp/", import.meta.url), { recursive: true });
      writeFileSync(cacheFile, JSON.stringify([...cache]));
    }
    await crawlAll("pass 2: replay of the same bodies, steady state (nothing changed)", replay, 1);
  } finally {
    await proxy.dispose();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
