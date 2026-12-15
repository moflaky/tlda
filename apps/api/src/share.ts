/**
 * Share previews for `/company/:slug` and `/posting/:id`.
 *
 * The site is one SPA, so every page is the same index.html. For these two routes the Worker (listed in
 * `run_worker_first`) fetches the built index.html from the assets binding and rewrites <title>, the meta
 * description and the Open Graph tags from the same D1 data the read API uses, so a pasted link previews as
 * "Acme: 42 open roles, median 31 days open". Only the small meta result is cached (Cache API, keyed with the
 * rollup day like the read routes), never the HTML: a deploy changes the hashed asset names inside it.
 * Any failure serves the plain index.html.
 */
import type { Context, Hono } from "hono";
import { IdParamSchema, SlugParamSchema } from "@tlda/shared";
import type { AppBindings } from "./env";
import { now } from "./lib/clock";
import { START_EXPR } from "./cron/rollup";
import { cacheFor, enforceLimit, TTL_ROLLUP, versionFor, type ReadDeps } from "./read/cache";
import { daysBetween } from "./read/routes";

export interface ShareMeta {
  title: string;
  description: string;
}

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const plural = (n: number, one: string): string =>
  `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;

/** The meta tags index.html carries, as `[attribute, value]`. Replaced in place; a missing tag is left alone. */
const META: [attr: "name" | "property", key: string, field: "description" | "title" | "url"][] = [
  ["name", "description", "description"],
  ["property", "og:title", "title"],
  ["property", "og:description", "description"],
  ["property", "og:url", "url"],
];

/** Pure: swap the title and meta tags in the built index.html. Exported for tests. */
export function applyShareMeta(html: string, meta: ShareMeta, url: string): string {
  const values = { title: meta.title, description: meta.description, url };
  let out = html.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(meta.title)}</title>`);
  for (const [attr, key, field] of META) {
    const re = new RegExp(`(<meta\\s+${attr}="${key}"\\s+content=")[^"]*(")`);
    out = out.replace(re, (_m, a: string, b: string) => `${a}${esc(values[field])}${b}`);
  }
  return out;
}

export function companyMeta(
  name: string,
  open: number,
  medianDays: number | null,
  checked = true,
): ShareMeta {
  if (!checked) {
    return {
      title: `${name} · tl;da`,
      description: `${name}'s job board is queued for its first check on tl;da, the Job Market Index.`,
    };
  }
  const median =
    medianDays === null ? "" : `, median ${plural(Math.round(medianDays), "day")} open`;
  const roles = open === 0 ? "no open roles" : plural(open, "open role");
  return {
    title: `${name}: ${roles}${median} · tl;da`,
    description:
      open === 0
        ? `${name} has no open roles on its public job board. Dates and counts from tl;da, the Job Market Index.`
        : `${name} has ${plural(open, "open role")}${median.replace(", median", ". Median")}. Dates and counts from its public job board, on tl;da.`,
  };
}

export function postingMeta(
  title: string,
  company: string,
  days: number | null,
  closed: boolean,
): ShareMeta {
  const when =
    days === null
      ? ""
      : closed
        ? `closed after ${plural(days, "day")}`
        : `open ${plural(days, "day")}`;
  return {
    title: `${title} at ${company}${when ? `: ${when}` : ""} · tl;da`,
    description: `${title} at ${company}${when ? `, ${when}` : ""}. Its timeline of changes and reposts, from the company's public job board, on tl;da.`,
  };
}

type Ctx = Context<AppBindings>;

async function plainIndex(c: Ctx): Promise<Response | null> {
  if (!c.env.ASSETS) return null;
  const res = await c.env.ASSETS.fetch(new Request(new URL("/", c.req.url)));
  return res.ok ? res : null;
}

/** `null` = not found; `undefined` is never returned. */
async function lookup(c: Ctx, kind: "company" | "posting", key: string): Promise<ShareMeta | null> {
  const db = c.env.DB;
  if (kind === "company") {
    const row = await db
      .prepare(
        `SELECT c.name, c.open_count, c.last_ok_at,
           (SELECT median_days_open FROM company_daily d WHERE d.company_id = c.id ORDER BY d.day DESC LIMIT 1) AS median
         FROM companies c WHERE c.slug = ?1 LIMIT 1`,
      )
      .bind(key)
      .first<{
        name: string;
        open_count: number;
        last_ok_at: string | null;
        median: number | null;
      }>();
    return row ? companyMeta(row.name, row.open_count, row.median, row.last_ok_at !== null) : null;
  }
  const row = await db
    .prepare(
      `SELECT p.title, c.name, p.closed_at, ${START_EXPR} AS start_at
       FROM postings p JOIN companies c ON c.id = p.company_id WHERE p.id = ?1 LIMIT 1`,
    )
    .bind(Number(key))
    .first<{ title: string; name: string; closed_at: string | null; start_at: string | null }>();
  if (!row) return null;
  const days = row.start_at
    ? daysBetween(row.start_at, row.closed_at ?? now().toISOString())
    : null;
  return postingMeta(row.title, row.name, days, row.closed_at !== null);
}

/** Meta for one page, through the Cache API (key includes the rollup day). */
async function metaFor(
  c: Ctx,
  deps: ReadDeps,
  kind: "company" | "posting",
  key: string,
): Promise<ShareMeta | null> {
  const cache = cacheFor(deps);
  const rv = await versionFor(c.env.DB)();
  const cacheKey = new Request(
    `${new URL(c.req.url).origin}/__share/${kind}/${encodeURIComponent(key)}?rv=${encodeURIComponent(rv)}`,
  );
  const hit = cache ? await cache.match(cacheKey) : undefined;
  if (hit) return (await hit.json()) as ShareMeta | null;

  await enforceLimit(c, deps);
  const meta = await lookup(c, kind, key);
  if (cache) {
    const put = cache
      .put(
        cacheKey,
        new Response(JSON.stringify(meta), {
          headers: {
            "content-type": "application/json",
            "cache-control": `public, max-age=${TTL_ROLLUP}`,
          },
        }),
      )
      .catch(() => undefined);
    try {
      c.executionCtx.waitUntil(put);
    } catch {
      await put; // no execution context (tests)
    }
  }
  return meta;
}

/** og:url and og:image both point at production, whatever host served the request. */
const CANONICAL_ORIGIN = "https://tlda.app";

export function registerSharePreview(app: Hono<AppBindings>, deps: ReadDeps = {}): void {
  const handle = async (c: Ctx): Promise<Response> => {
    const index = await plainIndex(c);
    if (!index) return new Response("The site is not available.", { status: 503 });
    const m = /^\/(company|posting)\/([^/]+)\/?$/.exec(new URL(c.req.url).pathname);
    const kind = m?.[1] as "company" | "posting" | undefined;
    const key = m?.[2];
    const valid =
      kind && key && (kind === "company" ? SlugParamSchema : IdParamSchema).safeParse(key).success;
    if (!kind || !key || !valid) {
      // Malformed slug or id: the SPA shows its own not-found page, with a 404 status.
      return new Response(index.body, { status: 404, headers: index.headers });
    }
    try {
      const meta = await metaFor(c, deps, kind, key);
      if (!meta) return new Response(index.body, { status: 404, headers: index.headers });
      const url = `${CANONICAL_ORIGIN}/${kind}/${key}`;
      const html = applyShareMeta(await index.text(), meta, url);
      return new Response(html, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "public, max-age=0, must-revalidate",
        },
      });
    } catch {
      // D1, cache or limiter trouble: the page still loads, just without its own preview.
      return (await plainIndex(c)) ?? new Response("The site is not available.", { status: 503 });
    }
  };
  app.get("/company/*", handle);
  app.get("/posting/*", handle);
}
