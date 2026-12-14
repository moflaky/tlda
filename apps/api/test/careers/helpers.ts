import { readFileSync } from "node:fs";
import type { CareersJob, Fetcher } from "../../src/careers";

export const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../fixtures/careers/${name}.json`, import.meta.url), "utf8"));

export const GH_STRIPE = "https://boards-api.greenhouse.io/v1/boards/stripe/jobs";
export const LEVER_PALANTIR = "https://api.lever.co/v0/postings/palantir?mode=json";
export const ASHBY_RAMP = "https://api.ashbyhq.com/posting-api/job-board/ramp";

/** Fetch stub: routes maps URL -> JSON body (or a status number). Anything else is a 404. */
export function mockAts(routes: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const fetch: Fetcher = async (input) => {
    calls.push(input);
    const hit = routes[input];
    if (hit === undefined) return new Response('{"error":"not found"}', { status: 404 });
    if (typeof hit === "number") return new Response("err", { status: hit });
    return new Response(JSON.stringify(hit), { status: 200 });
  };
  return { fetch, calls, routes };
}

let seq = 0;
export function job(over: Partial<CareersJob> & { title: string }): CareersJob {
  seq++;
  return {
    url: `https://example.com/jobs/view/${seq}`,
    source: "other",
    text: `Responsibilities and requirements for posting number ${seq}, ${over.title}.`,
    ...over,
  };
}

export const row = <T>(db: D1Database, sql: string, ...p: unknown[]) =>
  db
    .prepare(sql)
    .bind(...p)
    .first<T>();
