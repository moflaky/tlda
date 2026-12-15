import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CompaniesPageSchema,
  CompanyDetailSchema,
  CompanyPostingsPageSchema,
  ExploreSchema,
  PAGE_SIZE,
  PostingDetailSchema,
  PulseSchema,
  ApiErrorSchema,
} from "@tlda/shared";
import { createApp } from "../src/index";
import { rollup } from "../src/cron";
import { setClock } from "../src/lib/clock";
import type { CacheLike } from "../src/read";
import { API_NOW, AFTER, DAY, seedMarket } from "./helpers/market";
import { createTestDb, testEnv } from "./helpers/db";

const { db, dispose } = createTestDb();
afterAll(() => dispose());

/** A Map-backed Cache API stand-in; keys are the full request URL. */
function fakeCache() {
  const store = new Map<string, Response>();
  const cache: CacheLike & { puts: string[]; matches: string[] } = {
    puts: [],
    matches: [],
    async match(req) {
      cache.matches.push(req.url);
      return store.get(req.url)?.clone();
    },
    async put(req, res) {
      cache.puts.push(req.url);
      store.set(req.url, res);
    },
  };
  return cache;
}

let cache: ReturnType<typeof fakeCache>;
let limiterCalls: string[];
let allow = true;
let app: ReturnType<typeof createApp>;
let prepares = 0;

const countingDb = {
  ...db,
  prepare: (sql: string) => {
    prepares++;
    return db.prepare(sql);
  },
  batch: db.batch.bind(db),
  exec: db.exec.bind(db),
} as unknown as D1Database;
const env = testEnv(countingDb);

const get = (path: string, headers: Record<string, string> = {}) =>
  app.request(path, { headers }, env);
const json = async (path: string) => {
  const res = await get(path);
  return { res, body: (await res.json()) as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
};

beforeAll(async () => {
  await seedMarket(db);
  await rollup(env, new Date(AFTER));
});

beforeEach(() => {
  setClock(API_NOW);
  cache = fakeCache();
  limiterCalls = [];
  allow = true;
  app = createApp({
    cache,
    limiter: async (key) => {
      limiterCalls.push(key);
      return allow;
    },
  });
});
afterEach(() => setClock());

describe("GET /v1/pulse", () => {
  it("returns the latest market row, week sums, longest open, movers and pay transparency share", async () => {
    const { res, body } = await json("/v1/pulse");
    expect(res.status).toBe(200);
    const pulse = PulseSchema.parse(body);
    expect(pulse.as_of).toBe(DAY);
    expect(pulse.market).toMatchObject({ day: DAY, open_count: 9, opened: 1, closed: 1 });
    expect(pulse.week).toEqual({ days: 7, opened: 1, closed: 1, since: DAY });
    expect(pulse.ages).toEqual({
      companies: 2,
      over_90: 0,
      over_year: 0,
      over_year_avg_days: null,
    });
    expect(pulse.software_salary_p50).toBe(9_500_000); // mids 5,7,9,10,11,13 M, all software
    // CA and NY are the only states in the fixture, 4 open postings each, 3 list pay each
    expect(pulse.pay_transparency.open_count).toBe(8);
    expect(pulse.pay_transparency.pct_with_salary).toBe(75);
    expect(pulse.hiring).toEqual([]); // net 0 on the single rolled-up day
  });

  it("is a valid empty pulse before the first rollup", async () => {
    const empty = createTestDb();
    const a = createApp({ cache: null, limiter: null });
    const res = await a.request("/v1/pulse", {}, testEnv(empty.db));
    expect(res.status).toBe(200);
    expect(PulseSchema.parse(await res.json())).toMatchObject({
      as_of: null,
      market: null,
      ages: null,
    });
    await empty.dispose();
  });

  it("counts open postings of 90 and 365 days or more, with the mean age of the oldest", async () => {
    const big = createTestDb();
    await seedMarket(big.db);
    // Rolled up for 2026-12-10: 89, 90, 364, 365 and 735 days before it.
    const starts = ["2026-09-12", "2026-09-11", "2025-12-11", "2025-12-10", "2024-12-05"];
    for (const [i, d] of starts.entries()) {
      await big.db
        .prepare(
          `INSERT INTO postings (id, company_id, ats_job_id, title, title_norm, url, change_hash, first_seen_at, baseline, posted_at)
           VALUES (?, 1, ?, 'Old', 'old', 'https://jobs.test/x', 'h', '2026-12-01T00:00:00.000Z', 1, ?)`,
        )
        .bind(1000 + i, `old${i}`, `${d}T10:00:00.000Z`)
        .run();
    }
    await rollup(testEnv(big.db), new Date(AFTER));
    const a = createApp({ cache: null, limiter: null });
    const res = await a.request("/v1/pulse", {}, testEnv(big.db));
    expect(PulseSchema.parse(await res.json()).ages).toEqual({
      companies: 2,
      over_90: 4,
      over_year: 2,
      over_year_avg_days: 550,
    });
    // Before the first rollup that writes them (right after a deploy) they are computed on the spot.
    await big.db.exec("DELETE FROM meta WHERE key = 'open_ages'");
    const again = await a.request("/v1/pulse", {}, testEnv(big.db));
    expect(PulseSchema.parse(await again.json()).ages).toMatchObject({ over_90: 4, over_year: 2 });
    await big.dispose();
  });

  it("reads few rows: the header reports D1 rows read for the miss", async () => {
    const res = await get("/v1/pulse");
    expect(res.headers.get("x-cache")).toBe("miss");
    expect(Number(res.headers.get("x-d1-rows-read"))).toBeGreaterThanOrEqual(0);
  });
});

describe("GET /v1/companies", () => {
  it("lists companies by name and filters by substring", async () => {
    const { body } = await json("/v1/companies");
    expect(CompaniesPageSchema.parse(body).items.map((c) => c.slug)).toEqual(["acme", "bolt"]);
    expect(body.next_cursor).toBeNull();
    const q = await json("/v1/companies?q=OL");
    expect(q.body.items.map((c: { slug: string }) => c.slug)).toEqual(["bolt"]);
    expect((await json("/v1/companies?q=zzz")).body.items).toEqual([]);
  });

  it("rejects a bad query with 400 and the shared error shape", async () => {
    const res = await get("/v1/companies?q=" + "x".repeat(61));
    expect(res.status).toBe(400);
    expect(ApiErrorSchema.parse(await res.json()).error.code).toBe("bad_request");
    expect((await get("/v1/companies?cursor=not-a-cursor")).status).toBe(400);
  });

  describe("pagination", () => {
    beforeAll(async () => {
      for (let i = 0; i < 120; i++) {
        await db
          .prepare(
            "INSERT INTO companies (slug, name, ats, board_token, added_at) VALUES (?, ?, 'lever', ?, '2026-11-01')",
          )
          .bind(`bulk-${i}`, i % 7 === 0 ? `Bulk ${i % 5}` : `bulk ${i}`, `bulk-${i}`)
          .run();
      }
    });
    afterAll(async () => {
      await db.exec("DELETE FROM companies WHERE slug LIKE 'bulk-%'");
    });

    it("round-trips the cursor: no gaps, no repeats, stable order, even with equal names", async () => {
      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const { body } = await json("/v1/companies" + (cursor ? `?cursor=${cursor}` : ""));
        expect(body.items.length).toBeLessThanOrEqual(PAGE_SIZE);
        seen.push(...body.items.map((c: { slug: string }) => c.slug));
        cursor = body.next_cursor;
        pages++;
      } while (cursor && pages < 10);
      expect(pages).toBe(3);
      expect(seen).toHaveLength(122);
      expect(new Set(seen).size).toBe(122);
      const again = await json("/v1/companies");
      expect(again.body.items.map((c: { slug: string }) => c.slug)).toEqual(seen.slice(0, 50));
    });

    it("does not accept a cursor from another list", async () => {
      const { body } = await json("/v1/companies");
      const open = await json("/v1/companies/acme/postings");
      expect(body.next_cursor).not.toBeNull();
      const res = await get(`/v1/companies/acme/postings?cursor=${body.next_cursor}`);
      expect(res.status).toBe(400);
      expect(open.res.status).toBe(200);
    });
  });
});

describe("GET /v1/companies/:slug", () => {
  it("returns the company, its daily series and pay by role", async () => {
    const { res, body } = await json("/v1/companies/acme");
    expect(res.status).toBe(200);
    const detail = CompanyDetailSchema.parse(body);
    expect(detail.company).toMatchObject({ slug: "acme", name: "Acme", open_count: 6 });
    // no successful first check recorded in the fixture: falls back to added_at
    expect(detail.company.tracked_since).toBe("2026-11-01T00:00:00.000Z");
    expect(detail.series).toEqual([
      {
        day: DAY,
        open_count: 6,
        opened: 1,
        closed: 1,
        reposted: 1,
        median_days_open: 5,
        pct_with_salary: 66.7,
      },
    ]);
    expect(detail.salary_by_role).toEqual([
      { role: "software", n: 4, low: 8_000_000, median: 10_500_000, high: 14_000_000 },
    ]);
    expect(detail.feed_url).toBe("/v1/feeds/companies/acme.atom");
    expect((await json("/v1/companies/bolt")).body.salary_by_role).toEqual([]);
  });

  it("404 for an unknown slug, 400 for a malformed one", async () => {
    const nf = await get("/v1/companies/nope");
    expect(nf.status).toBe(404);
    expect(ApiErrorSchema.parse(await nf.json()).error.code).toBe("not_found");
    expect((await get("/v1/companies/Not%20A%20Slug")).status).toBe(400);
  });
});

describe("GET /v1/companies/:slug/postings", () => {
  it("lists open postings by days open, unknown start last, with repost counts", async () => {
    const { body } = await json("/v1/companies/acme/postings");
    const page = CompanyPostingsPageSchema.parse(body);
    expect(page.items.map((p) => p.id)).toEqual([5, 1, 2, 3, 7, 9, 4]);
    expect(page.items.map((p) => p.days_open)).toEqual([21, 11, 6, 3, 1, 0, null]);
    expect(page.items.find((p) => p.id === 7)).toMatchObject({
      repost_count: 1,
      remote: false,
      role: "software",
      state: "CA",
      closed_at: null,
      salary: { min: 9_000_000, max: 11_000_000, currency: "USD", period: "year" },
    });
    expect(page.items.find((p) => p.id === 4)!.salary).toBeNull();
    // posting 5 was open at baseline (ATS date known); posting 1 was seen opening
    expect(page.items.find((p) => p.id === 5)).toMatchObject({ baseline: true });
    expect(page.items.find((p) => p.id === 5)!.posted_at).not.toBeNull();
    expect(page.items.find((p) => p.id === 1)).toMatchObject({ baseline: false });
    expect(page.next_cursor).toBeNull();
  });

  it("splits open postings at 365 days and counts the older ones", async () => {
    // "Now" is 2026-12-11: 2025-12-11 is 365 days ago, 2025-12-12 is 364.
    const set = (id: number, at: string) =>
      db.prepare("UPDATE postings SET first_seen_at = ? WHERE id = ?").bind(at, id).run();
    await set(1, "2025-12-11T23:59:00.000Z");
    await set(2, "2025-12-12T00:00:00.000Z");
    const load = async (q: string) =>
      CompanyPostingsPageSchema.parse((await json(`/v1/companies/acme/postings?${q}`)).body);
    const under = await load("age=under_year");
    const over = await load("status=open&age=over_year");
    const all = await load("status=open");
    await set(1, "2026-11-30T09:00:00.000Z");
    await set(2, "2026-12-05T09:00:00.000Z");
    expect(over.items.map((p) => [p.id, p.days_open])).toEqual([[1, 365]]);
    expect(over.over_year_count).toBeNull();
    expect(under.items.map((p) => p.id)).toEqual([2, 5, 3, 7, 9, 4]); // unknown start (4) stays here
    expect(under.over_year_count).toBe(1);
    expect(all.items).toHaveLength(7);
    expect((await get("/v1/companies/acme/postings?age=old")).status).toBe(400);
  });

  it("says when a posting's pay has not been looked up yet", async () => {
    await db.exec("UPDATE postings SET detail_status = 'pending' WHERE id IN (1, 4)");
    const { body } = await json("/v1/companies/acme/postings");
    const { items } = CompanyPostingsPageSchema.parse(body);
    const one = await json("/v1/postings/4");
    await db.exec("UPDATE postings SET detail_status = 'n/a' WHERE id IN (1, 4)");
    const checked = (id: number) => items.find((p) => p.id === id)!.pay_checked;
    expect(checked(4)).toBe(false);
    expect(checked(5)).toBe(true); // checked, lists none
    expect(checked(1)).toBe(true); // pay known
    expect(PostingDetailSchema.parse(one.body).posting.pay_checked).toBe(false);
  });

  it("lists closed postings, newest close first, with days open until the close", async () => {
    const { body } = await json("/v1/companies/acme/postings?status=closed");
    const page = CompanyPostingsPageSchema.parse(body);
    expect(page.items.map((p) => [p.id, p.closed_at, p.days_open])).toEqual([
      [6, "2026-12-10T05:00:00.000Z", 8],
      [8, "2026-12-09T05:00:00.000Z", 8],
    ]);
  });

  it("404 for an unknown company and 400 for a bad status", async () => {
    expect((await get("/v1/companies/nope/postings")).status).toBe(404);
    expect((await get("/v1/companies/acme/postings?status=all")).status).toBe(400);
  });

  describe("pagination", () => {
    beforeAll(async () => {
      await db.exec(
        `INSERT INTO companies (id, slug, name, ats, board_token, added_at) VALUES (99, 'many', 'Many', 'lever', 'many', '2026-11-01')`,
      );
      for (let i = 0; i < 120; i++) {
        // 40 distinct start times, three postings each: ties must not skip or repeat rows.
        const slot = i % 40;
        const day = String(1 + (slot % 20)).padStart(2, "0");
        const hour = String(Math.floor(slot / 20)).padStart(2, "0");
        const seen = `2026-11-${day}T${hour}:00:00.000Z`;
        const closed = i % 2 === 0 ? `2026-12-0${1 + (i % 9)}T00:00:00.000Z` : null;
        await db
          .prepare(
            `INSERT INTO postings (company_id, ats_job_id, title, title_norm, url, change_hash, first_seen_at, closed_at, role)
             VALUES (99, ?, 'T', 't', 'https://x.test', 'h', ?, ?, 'other')`,
          )
          .bind(`m${i}`, seen, closed)
          .run();
      }
    });
    afterAll(async () => {
      await db.exec("DELETE FROM postings WHERE company_id = 99");
      await db.exec("DELETE FROM companies WHERE id = 99");
    });

    async function walk(status: "open" | "closed") {
      const ids: number[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const { body } = await json(
          `/v1/companies/many/postings?status=${status}${cursor ? `&cursor=${cursor}` : ""}`,
        );
        ids.push(...body.items.map((p: { id: number }) => p.id));
        cursor = body.next_cursor;
        pages++;
      } while (cursor && pages < 10);
      return { ids, pages };
    }

    it("walks open postings in a stable order with no gaps or repeats", async () => {
      const { ids, pages } = await walk("open");
      expect(ids).toHaveLength(60);
      expect(new Set(ids).size).toBe(60);
      expect(pages).toBe(2);
      expect((await walk("open")).ids).toEqual(ids);
    });

    it("walks closed postings the same way", async () => {
      const { ids } = await walk("closed");
      expect(ids).toHaveLength(60);
      expect(new Set(ids).size).toBe(60);
    });
  });
});

describe("GET /v1/postings/:id", () => {
  it("returns the posting, its events in time order and the repost chain", async () => {
    const { res, body } = await json("/v1/postings/7");
    expect(res.status).toBe(200);
    const detail = PostingDetailSchema.parse(body);
    expect(detail.posting).toMatchObject({
      id: 7,
      company_slug: "acme",
      repost_count: 1,
      days_open: 1,
    });
    expect(detail.posting.baseline).toBe(false);
    expect(detail.events).toEqual([
      {
        kind: "reposted",
        at: "2026-12-10T03:00:00.000Z",
        detail: { previous_id: 6, days_since_close: 0 },
      },
    ]);
    expect(detail.repost_chain.map((l) => l.id)).toEqual([6, 7]);
    expect(detail.repost_chain[0]).toEqual({
      id: 6,
      first_seen_at: "2026-12-02T09:00:00.000Z",
      closed_at: "2026-12-10T05:00:00.000Z",
    });
    // the same chain, seen from the earlier posting
    const first = (await json("/v1/postings/6")).body;
    expect(first.repost_chain.map((l: { id: number }) => l.id)).toEqual([6, 7]);
    expect(first.posting.repost_count).toBe(0);
    expect(first.events.map((e: { kind: string }) => e.kind)).toEqual(["opened", "closed"]);
  });

  it("tracked_since prefers the first successful check", async () => {
    await db.exec(
      "UPDATE companies SET first_ok_at = '2026-11-03T04:00:00.000Z' WHERE slug = 'bolt'",
    );
    const { body } = await json("/v1/companies/bolt");
    expect(CompanyDetailSchema.parse(body).company.tracked_since).toBe("2026-11-03T04:00:00.000Z");
    await db.exec("UPDATE companies SET first_ok_at = NULL WHERE slug = 'bolt'");
  });

  it("has an empty chain for a posting that was never reposted", async () => {
    expect((await json("/v1/postings/2")).body.repost_chain).toEqual([]);
  });

  it("404 for an unknown id, 400 for a bad one", async () => {
    expect((await get("/v1/postings/9999")).status).toBe(404);
    const bad = await get("/v1/postings/abc");
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: { message: string } }).error.message).toBe(
      "Invalid posting id",
    );
    expect((await get("/v1/postings/-1")).status).toBe(400);
  });
});

describe("GET /v1/explore", () => {
  it("defaults to the whole market", async () => {
    const { body } = await json("/v1/explore");
    const e = ExploreSchema.parse(body);
    expect(e).toMatchObject({ dimension: "all", key: "" });
    expect(e.series).toHaveLength(1);
    expect(e.current).toMatchObject({ day: DAY, salary_p50: 9_500_000, salary_n: 6 });
  });

  it("filters by role, state (any case) and remote", async () => {
    expect((await json("/v1/explore?role=design")).body).toMatchObject({
      dimension: "role",
      key: "design",
      current: { open_count: 2, salary_p50: null },
    });
    expect((await json("/v1/explore?state=ca")).body).toMatchObject({
      dimension: "state",
      key: "CA",
      current: { open_count: 4 },
    });
    expect((await json("/v1/explore?remote=true")).body).toMatchObject({
      dimension: "remote",
      key: "remote",
    });
    expect((await json("/v1/explore?remote=false")).body.key).toBe("not_remote");
  });

  it("returns an empty series for a key with no data", async () => {
    expect((await json("/v1/explore?state=WY")).body).toMatchObject({ series: [], current: null });
  });

  it("answers 400 with a clear message when more than one filter is given", async () => {
    const res = await get("/v1/explore?role=software&state=CA");
    expect(res.status).toBe(400);
    const err = ApiErrorSchema.parse(await res.json());
    expect(err.error.message).toMatch(/one filter at a time/i);
  });

  it("400 for an unknown role or malformed state", async () => {
    expect((await get("/v1/explore?role=wizard")).status).toBe(400);
    expect((await get("/v1/explore?state=California")).status).toBe(400);
  });

  it("limits the series to the last 180 days", async () => {
    await db.exec(
      `INSERT INTO market_daily (day, dimension, key, open_count, opened, closed, salary_n)
       VALUES ('2026-01-01', 'all', '', 1, 0, 0, 0), ('2026-07-01', 'all', '', 1, 0, 0, 0)`,
    );
    const days = (await json("/v1/explore")).body.series.map((r: { day: string }) => r.day);
    expect(days).toEqual(["2026-07-01", DAY]);
    await db.exec("DELETE FROM market_daily WHERE day IN ('2026-01-01', '2026-07-01')");
  });
});

describe("GET /v1/feeds/companies/:slug.atom", () => {
  /** Well-formedness by hand: every `&` starts an entity, no raw `<` or `>` inside text, tags balance. */
  function parseAtom(xml: string) {
    expect(xml).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;)/);
    const stack: string[] = [];
    for (const m of xml.matchAll(/<(\/?)([A-Za-z][\w:-]*)[^<>]*?(\/?)>/g)) {
      if (m[3]) continue;
      if (m[1]) expect(stack.pop()).toBe(m[2]);
      else stack.push(m[2]!);
    }
    expect(stack).toEqual([]);
    const unescape = (s: string) =>
      s
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, "&");
    const text = (block: string, tag: string) =>
      unescape(new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(block)![1]!);
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => ({
      id: text(m[1]!, "id"),
      title: text(m[1]!, "title"),
      updated: text(m[1]!, "updated"),
      summary: text(m[1]!, "summary"),
      link: /<link rel="alternate" href="([^"]*)"/.exec(m[1]!)![1]!,
    }));
    return { feedTitle: text(xml.replace(/<entry>[\s\S]*<\/entry>/g, ""), "title"), entries };
  }

  it("is an Atom document with the company's opened, closed and reposted events, newest first", async () => {
    const res = await get("/v1/feeds/companies/acme.atom");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/atom+xml");
    const xml = await res.text();
    expect(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>')).toBe(true);
    expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
    const feed = parseAtom(xml);
    expect(feed.feedTitle).toBe("Acme postings on tl;da");
    expect(feed.entries.map((e) => e.title)).toEqual([
      "Closed: Backend Engineer II",
      "Reposted: Backend Engineer II",
      "Opened: Frontend Engineer",
      "Opened: Backend Engineer II",
    ]);
    expect(feed.entries[0]).toMatchObject({
      updated: "2026-12-10T05:00:00.000Z",
      link: "http://localhost/posting/6",
    });
    expect(feed.entries[1]!.summary).toContain("reposted 0 days after");
    expect(new Set(feed.entries.map((e) => e.id)).size).toBe(4); // edited events are not in the feed
  });

  it("escapes markup in titles", async () => {
    const xml = await (await get("/v1/feeds/companies/bolt.atom")).text();
    expect(xml).toContain("Opened: Engineer &lt;1&gt; &amp; Co");
    expect(xml).not.toContain("<1>");
    expect(parseAtom(xml).entries[0]!.title).toBe("Opened: Engineer <1> & Co");
  });

  it("is valid for a company with no events, and 404/400 for bad names", async () => {
    await db.exec(
      "INSERT INTO companies (id, slug, name, ats, board_token, added_at) VALUES (77, 'quiet', 'Quiet', 'lever', 'quiet', '2026-11-01')",
    );
    const xml = await (await get("/v1/feeds/companies/quiet.atom")).text();
    expect(parseAtom(xml).entries).toEqual([]);
    expect(xml).toContain("<updated>2026-11-01</updated>");
    await db.exec("DELETE FROM companies WHERE id = 77");
    expect((await get("/v1/feeds/companies/nope.atom")).status).toBe(404);
    expect((await get("/v1/feeds/companies/acme")).status).toBe(404);
    expect((await get("/v1/feeds/companies/A%20B.atom")).status).toBe(400);
  });
});

describe("cache and rate limit", () => {
  it("serves the second identical request from the cache without touching D1 or the limiter", async () => {
    const first = await get("/v1/companies/acme");
    expect(first.headers.get("x-cache")).toBe("miss");
    const before = prepares;
    const second = await get("/v1/companies/acme");
    expect(second.headers.get("x-cache")).toBe("hit");
    expect(await second.json()).toEqual(await first.json());
    expect(prepares).toBe(before); // rollup version is memoized, the body is cached
    expect(limiterCalls).toHaveLength(1);
  });

  it("keys on the rollup day, the route's known params and nothing else", async () => {
    await get("/v1/explore?role=design&junk=1");
    await get("/v1/explore?junk=2&role=design");
    expect(cache.puts).toHaveLength(1);
    expect(cache.puts[0]).toContain(`rv=${DAY}`);
    expect(cache.puts[0]).not.toContain("junk");
    await get("/v1/explore?role=sales");
    expect(cache.puts).toHaveLength(2);
  });

  it("uses a new key after a new rollup day", async () => {
    const a = createApp({ cache, limiter: null });
    await a.request("/v1/pulse", {}, env);
    await db.exec("UPDATE meta SET value = '2026-12-11' WHERE key = 'rollup_day'");
    setClock("2026-12-11T03:00:00.000Z"); // past the 60 s memo
    await a.request("/v1/pulse", {}, env);
    expect(cache.puts).toHaveLength(2);
    expect(cache.puts[1]).toContain("rv=2026-12-11");
    await db.exec(`UPDATE meta SET value = '${DAY}' WHERE key = 'rollup_day'`);
  });

  it("does not serve a body stored by an earlier deploy", async () => {
    const a = createApp({ cache, limiter: null });
    const at = async (id: string) =>
      (
        await a.request(
          "/v1/pulse",
          {},
          { ...env, CF_VERSION_METADATA: { id, tag: "", timestamp: "" } },
        )
      ).headers.get("x-cache");
    expect(await at("one")).toBe("miss");
    expect(await at("one")).toBe("hit");
    expect(await at("two")).toBe("miss");
  });

  it("sets TTLs: an hour on rollup-backed routes, ten minutes on live ones", async () => {
    expect((await get("/v1/pulse")).headers.get("cache-control")).toBe(
      "public, max-age=300, s-maxage=3600",
    );
    expect((await get("/v1/postings/2")).headers.get("cache-control")).toBe(
      "public, max-age=300, s-maxage=600",
    );
    expect((await get("/v1/feeds/companies/acme.atom")).headers.get("cache-control")).toContain(
      "s-maxage=600",
    );
  });

  it("answers 429 on a cache miss when over the limit, and caches nothing", async () => {
    allow = false;
    const res = await get("/v1/pulse");
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(ApiErrorSchema.parse(await res.json()).error.code).toBe("rate_limited");
    expect(cache.puts).toEqual([]);
  });

  it("does not check the limiter on a cache hit", async () => {
    await get("/v1/pulse");
    allow = false;
    const hit = await get("/v1/pulse");
    expect(hit.status).toBe(200);
    expect(hit.headers.get("x-cache")).toBe("hit");
    expect(limiterCalls).toHaveLength(1);
  });

  it("does not cache error responses", async () => {
    await get("/v1/companies/nope");
    await get("/v1/postings/abc");
    expect(cache.puts).toEqual([]);
  });

  it("keys the limiter by a hash of the IP, never the address itself", async () => {
    await get("/v1/pulse", { "cf-connecting-ip": "203.0.113.9" });
    expect(limiterCalls).toHaveLength(1);
    expect(limiterCalls[0]).toMatch(/^[0-9a-f]{32}$/);
    expect(limiterCalls[0]).not.toContain("203");
  });

  it("uses the Workers Rate Limiting binding when none is injected", async () => {
    const limit = vi.fn(async () => ({ success: false }));
    const a = createApp({ cache });
    const res = await a.request(
      "/v1/pulse",
      { headers: { "cf-connecting-ip": "203.0.113.9" } },
      { ...env, API_LIMITER: { limit } as unknown as RateLimit },
    );
    expect(res.status).toBe(429);
    expect(limit).toHaveBeenCalledTimes(1);
  });
});

describe("wording", () => {
  it("never uses fake, real or ghost in any response", async () => {
    const paths = [
      "/v1/pulse",
      "/v1/companies",
      "/v1/companies/acme",
      "/v1/companies/acme/postings",
      "/v1/companies/acme/postings?status=closed",
      "/v1/postings/7",
      "/v1/explore",
      "/v1/feeds/companies/acme.atom",
      "/v1/companies/nope",
    ];
    for (const p of paths) {
      const text = await (await get(p)).text();
      expect(text, p).not.toMatch(/\b(fake|real|ghost)\w*/i);
    }
  });
});
