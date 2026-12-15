import type { Context, MiddlewareHandler } from "hono";
import type { AppBindings } from "../env";
import { now } from "../lib/clock";
import { HttpError } from "../lib/errors";
import { sha256Hex } from "../lib/hash";
import { reader, type Reader } from "./db";

/** The slice of the Workers Cache API the read routes use. Tests pass a fake. */
export interface CacheLike {
  match(key: Request): Promise<Response | undefined>;
  put(key: Request, response: Response): Promise<void>;
}

/** True = allowed, false = over the limit. Keyed by hashed client id; the production one is the Rate Limiting binding. */
export type Limiter = (key: string) => Promise<boolean>;

export interface ReadDeps {
  cache?: CacheLike | null;
  limiter?: Limiter | null;
}

/** Browsers may reuse a response this long; the edge TTL is per route. */
export const BROWSER_MAX_AGE = 300;
export const TTL_ROLLUP = 3600;
export const TTL_LIVE = 600;
/** How long one isolate trusts the rollup day it read from `meta`. */
export const VERSION_MEMO_MS = 60_000;

declare module "hono" {
  interface ContextVariableMap {
    reader: Reader;
  }
}

/** Reads `meta.rollup_day` (one D1 row), memoized per app instance for VERSION_MEMO_MS. */
export function rollupVersion(db: D1Database) {
  let memo: { value: string; at: number } | null = null;
  return async (): Promise<string> => {
    const t = now().getTime();
    if (memo && t - memo.at < VERSION_MEMO_MS && t >= memo.at) return memo.value;
    const row = await db
      .prepare("SELECT value FROM meta WHERE key = 'rollup_day'")
      .first<{ value: string }>();
    memo = { value: row?.value ?? "none", at: t };
    return memo.value;
  };
}

function cacheKey(url: string, params: readonly string[], rv: string, build: string): Request {
  const u = new URL(url);
  const keep = new URLSearchParams();
  for (const name of [...params].sort()) {
    const v = u.searchParams.get(name);
    if (v !== null) keep.set(name, v);
  }
  keep.set("rv", rv);
  keep.set("build", build);
  u.search = keep.toString();
  return new Request(u.toString(), { method: "GET" });
}

function defaultCache(): CacheLike | null {
  const c = (globalThis as { caches?: { default?: CacheLike } }).caches;
  return c?.default ?? null;
}

const versions = new WeakMap<D1Database, () => Promise<string>>();

/** The memoized rollup version for one database (shared by the read routes and the share previews). */
export function versionFor(db: D1Database): () => Promise<string> {
  let version = versions.get(db);
  if (!version) versions.set(db, (version = rollupVersion(db)));
  return version;
}

export function cacheFor(deps: ReadDeps): CacheLike | null {
  return deps.cache === undefined ? defaultCache() : deps.cache;
}

/** Per-IP read limit (no-op when no limiter is configured). Throws a 429 HttpError over the limit. */
export async function enforceLimit(c: Context<AppBindings>, deps: ReadDeps): Promise<void> {
  const limiter =
    deps.limiter === undefined
      ? c.env.API_LIMITER
        ? (k: string) => c.env.API_LIMITER!.limit({ key: k }).then((o) => o.success)
        : null
      : deps.limiter;
  if (!limiter) return;
  const ip = c.req.header("cf-connecting-ip") ?? "unknown";
  const id = (await sha256Hex(ip + (c.env.IP_HASH_SALT ?? ""))).slice(0, 32);
  if (!(await limiter(id))) {
    c.header("retry-after", "60");
    throw new HttpError("rate_limited", "Too many requests. Try again in a minute.", 429);
  }
}

/**
 * Cache API in front of read routes (`makeCached(deps)(ttl, params)` gives the middleware for one route). Key = path + the route's known query params + `rv=<rollup_day>`, so a new
 * rollup day makes new keys and nothing needs purging. `build=<deployed version>` does the same for a deploy,
 * whose response shape may differ from what the last one stored. The rate limit runs only on a miss: a hit costs
 * neither D1 nor a limiter call. Only 200 responses are stored.
 */
export function makeCached(deps: ReadDeps) {
  return (ttl: number, params: readonly string[] = []): MiddlewareHandler<AppBindings> =>
    async (c, next) => {
      const db = c.env.DB;
      const rv = await versionFor(db)();

      const cache = cacheFor(deps);
      const key = cacheKey(c.req.url, params, rv, c.env.CF_VERSION_METADATA?.id ?? "dev");
      const browser = `public, max-age=${BROWSER_MAX_AGE}, s-maxage=${ttl}`;

      const hit = cache ? await cache.match(key) : undefined;
      if (hit) {
        const res = new Response(hit.body, hit);
        res.headers.set("cache-control", browser);
        res.headers.set("x-cache", "hit");
        return res;
      }

      await enforceLimit(c, deps);

      const rd = reader(db);
      c.set("reader", rd);
      await next();

      const res = c.res;
      if (res.status === 200) {
        // Store the body before the per-request debug headers are added, so a hit never repeats a stale count.
        const stored = cache ? res.clone() : null;
        res.headers.set("cache-control", browser);
        res.headers.set("x-cache", "miss");
        res.headers.set("x-d1-rows-read", String(rd.rows));
        if (cache && stored) {
          stored.headers.set("cache-control", `public, max-age=${ttl}`);
          const put = cache.put(key, stored).catch(() => undefined);
          try {
            c.executionCtx.waitUntil(put);
          } catch {
            await put; // no execution context (tests)
          }
        }
      }
    };
}
