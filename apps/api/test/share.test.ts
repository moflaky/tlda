import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createApp } from "../src/index";
import { rollup } from "../src/cron";
import { setClock } from "../src/lib/clock";
import type { CacheLike } from "../src/read";
import { applyShareMeta, companyMeta, postingMeta } from "../src/share";
import { AFTER, API_NOW, seedMarket } from "./helpers/market";
import { createTestDb, testEnv } from "./helpers/db";

/** The real, source index.html: the rewrite must keep matching the tags the site actually ships. */
const INDEX = readFileSync(new URL("../../site/index.html", import.meta.url), "utf8");

const { db, dispose } = createTestDb();
afterAll(() => dispose());

let assetFetches = 0;
const ASSETS = {
  fetch: async (req: Request) => {
    assetFetches++;
    expect(new URL(req.url).pathname).toBe("/");
    return new Response(INDEX, { headers: { "content-type": "text/html", etag: '"x"' } });
  },
} as unknown as Fetcher;
const env = testEnv(db, { ASSETS });

function fakeCache() {
  const store = new Map<string, Response>();
  const cache: CacheLike & { puts: string[] } = {
    puts: [],
    async match(req) {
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
let app: ReturnType<typeof createApp>;
const get = (path: string, e = env) => app.request(path, {}, e);

beforeAll(async () => {
  await seedMarket(db);
  await rollup(env, new Date(AFTER));
});
beforeEach(() => {
  setClock(API_NOW);
  assetFetches = 0;
  cache = fakeCache();
  app = createApp({ cache, limiter: null });
});
afterEach(() => setClock());

const attr = (html: string, key: string) =>
  new RegExp(`${key}"\\s+content="([^"]*)"`).exec(html)?.[1];

describe("applyShareMeta", () => {
  it("rewrites the title and the four meta tags the site ships", () => {
    const out = applyShareMeta(
      INDEX,
      { title: 'A & "B" <c> · tl;da', description: "desc" },
      "https://tlda.app/company/a",
    );
    expect(out).toContain("<title>A &amp; &quot;B&quot; &lt;c&gt; · tl;da</title>");
    expect(attr(out, 'name="description')).toBe("desc");
    expect(attr(out, 'property="og:title')).toBe("A &amp; &quot;B&quot; &lt;c&gt; · tl;da");
    expect(attr(out, 'property="og:description')).toBe("desc");
    expect(attr(out, 'property="og:url')).toBe("https://tlda.app/company/a");
    // Everything else is untouched.
    expect(out).toContain(
      '<meta property="og:image" content="https://tlda.app/og-storefront.png" />',
    );
    expect(out).toContain('<div id="root"></div>');
  });

  it("the source index.html has every tag the rewrite looks for", () => {
    for (const key of [
      'name="description',
      'property="og:title',
      'property="og:description',
      'property="og:url',
    ])
      expect(attr(INDEX, key), key).toBeTruthy();
    expect(INDEX).toMatch(/<title>[^<]+<\/title>/);
  });
});

describe("meta wording", () => {
  it("company", () => {
    expect(companyMeta("Acme", 42, 31).title).toBe(
      "Acme: 42 open roles, median 31 days open · tl;da",
    );
    expect(companyMeta("Acme", 1, null).title).toBe("Acme: 1 open role · tl;da");
    expect(companyMeta("Acme", 0, null).title).toBe("Acme: no open roles · tl;da");
    const pending = companyMeta("Acme", 0, null, false);
    expect(pending.title).toBe("Acme · tl;da");
    expect(pending.description).toBe(
      "tl;da, the Job Market Index, has no data from Acme's public job board yet.",
    );
    expect(companyMeta("Acme", 42, 31.4).description).toContain(
      "42 open roles. Median 31 days open.",
    );
  });
  it("posting", () => {
    expect(postingMeta("Engineer", "Acme", 45, false).title).toBe(
      "Engineer at Acme: open 45 days · tl;da",
    );
    expect(postingMeta("Engineer", "Acme", 1, true).title).toBe(
      "Engineer at Acme: closed after 1 day · tl;da",
    );
    expect(postingMeta("Engineer", "Acme", null, false).title).toBe("Engineer at Acme · tl;da");
  });
});

describe("GET /company/:slug and /posting/:id", () => {
  it("serves index.html with the company's numbers in the head", async () => {
    const res = await get("/company/acme");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
    const html = await res.text();
    const median = await db
      .prepare(
        "SELECT median_days_open AS m FROM company_daily WHERE company_id = 1 ORDER BY day DESC LIMIT 1",
      )
      .first<{ m: number | null }>();
    const open = await db
      .prepare("SELECT open_count AS n FROM companies WHERE id = 1")
      .first<{ n: number }>();
    const expected = companyMeta("Acme", open!.n, median!.m);
    expect(html).toContain(`<title>${expected.title}</title>`);
    expect(attr(html, 'property="og:title')).toBe(expected.title);
    expect(attr(html, 'property="og:url')).toBe("https://tlda.app/company/acme");
    expect(html).toContain('<div id="root"></div>'); // still the SPA shell
    expect(html).toMatch(/<script type="module"/);
  });

  it("serves a posting's title, company and days open", async () => {
    const html = await (await get("/posting/1")).text();
    expect(html).toContain("<title>Backend Engineer at Acme: open 11 days · tl;da</title>");
    expect(attr(html, 'property="og:url')).toBe("https://tlda.app/posting/1");
  });

  it("caches the meta (not the HTML) under the rollup day and skips D1 on a hit", async () => {
    await get("/company/acme");
    expect(cache.puts).toHaveLength(1);
    expect(cache.puts[0]).toContain("/__share/company/acme?rv=2026-12-10");
    let prepared = 0;
    const counting = {
      ...db,
      prepare: (sql: string) => {
        prepared++;
        return db.prepare(sql);
      },
    } as unknown as D1Database;
    const res = await app.request("/company/acme", {}, { ...env, DB: counting });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<title>Acme:");
    // Only the rollup-day lookup (memoized per DB object) may touch D1; no company query.
    expect(prepared).toBeLessThanOrEqual(1);
    expect(cache.puts).toHaveLength(1);
    expect(assetFetches).toBe(2); // index.html is always read fresh
  });

  it("unknown company or posting: the plain page with status 404", async () => {
    for (const path of ["/company/nope", "/posting/99999"]) {
      const res = await get(path);
      expect(res.status, path).toBe(404);
      const html = await res.text();
      expect(html, path).toContain("<title>tl;da — Job Market Index</title>");
    }
  });

  it("a malformed slug or id gets the plain page with status 404, without a lookup", async () => {
    for (const path of ["/company/Bad%20Slug", "/posting/abc", "/company/", "/company/a/b"]) {
      const res = await get(path);
      expect(res.status, path).toBe(404);
      expect(await res.text(), path).toContain("<title>tl;da — Job Market Index</title>");
    }
    expect(cache.puts).toHaveLength(0);
  });

  it("a trailing slash still works", async () => {
    expect(await (await get("/company/acme/")).text()).toContain("<title>Acme:");
  });

  it("falls back to the plain index.html when the lookup fails", async () => {
    const broken = {
      ...db,
      prepare: () => {
        throw new Error("d1 down");
      },
    } as unknown as D1Database;
    const res = await app.request("/company/zzz-unseen", {}, { ...env, DB: broken });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<title>tl;da — Job Market Index</title>");
  });

  it("falls back when the read limit is hit", async () => {
    const limited = createApp({ cache: fakeCache(), limiter: async () => false });
    const res = await limited.request("/posting/2", {}, env);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<title>tl;da — Job Market Index</title>");
  });

  it("answers 503 plain text when there is no asset binding", async () => {
    const res = await get("/company/acme", testEnv(db));
    expect(res.status).toBe(503);
  });

  it("leaves /v1 alone", async () => {
    const res = await get("/v1/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
  });
});
