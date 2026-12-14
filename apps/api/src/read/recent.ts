/**
 * `meta.recent_feed`: the newest opened and closed postings, rebuilt by the hourly dispatch cron so
 * `GET /v1/recent` reads one row and never touches `postings`.
 *
 * Both queries are an index seek with LIMIT inside a subquery (the join to `companies` runs on the 25 rows only):
 *   opened: idx_postings_recent_opened  (first_seen_at) WHERE baseline = 0
 *   closed: idx_postings_recent_closed  (closed_at) WHERE closed_at IS NOT NULL
 * About 25 + 25 index rows, 25 + 25 posting rows and 50 company rows read, one meta row written, per hour.
 */
import { RECENT_FEED_SIZE, type RecentItem } from "@tlda/shared";
import type { Env } from "../env";
import { now } from "../lib/clock";
import { START_EXPR } from "../cron/rollup";
import { daysBetween } from "./routes";

export const OPENED_SQL = `SELECT p.id, p.title, p.at, c.slug, c.name
  FROM (SELECT id, company_id, title, first_seen_at AS at FROM postings
        WHERE baseline = 0 ORDER BY first_seen_at DESC, id DESC LIMIT ${RECENT_FEED_SIZE}) p
  JOIN companies c ON c.id = p.company_id
  ORDER BY p.at DESC, p.id DESC`;

export const CLOSED_SQL = `SELECT p.id, p.title, p.at, p.start_at, c.slug, c.name
  FROM (SELECT id, company_id, title, closed_at AS at, ${START_EXPR} AS start_at FROM postings
        WHERE closed_at IS NOT NULL ORDER BY closed_at DESC, id DESC LIMIT ${RECENT_FEED_SIZE}) p
  JOIN companies c ON c.id = p.company_id
  ORDER BY p.at DESC, p.id DESC`;

interface Row {
  id: number;
  title: string;
  at: string;
  start_at?: string | null;
  slug: string;
  name: string;
}

const item = (r: Row): RecentItem => ({
  id: r.id,
  title: r.title,
  company_slug: r.slug,
  company_name: r.name,
  at: r.at,
  ...(r.start_at ? { days_open: daysBetween(r.start_at, r.at) } : {}),
});

/** Rebuild `meta.recent_feed`. A failure is logged and swallowed: a stale feed must not stop crawling. */
export async function refreshRecentFeed(env: Env, at: Date = now()): Promise<void> {
  try {
    const [opened, closed] = await Promise.all([
      env.DB.prepare(OPENED_SQL).all<Row>(),
      env.DB.prepare(CLOSED_SQL).all<Row>(),
    ]);
    const value = JSON.stringify({
      as_of: at.toISOString(),
      opened: opened.results.map(item),
      closed: closed.results.map(item),
    });
    await env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('recent_feed', ?1)")
      .bind(value)
      .run();
  } catch (e) {
    console.warn("recent feed refresh failed", (e as Error)?.name ?? "error");
  }
}
