import { readFileSync } from "node:fs";
import type { CareersJob, Fetcher } from "../../src/careers";
import { jobHash } from "../../src/jobs";
import { normalizeCompany } from "../../src/jobs/normalize";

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
    url: `https://www.linkedin.com/jobs/view/${seq}`,
    source: "linkedin",
    text: `Responsibilities and requirements for posting number ${seq}, ${over.title}.`,
    ...over,
  };
}

export async function seedUser(db: D1Database, id = "u1"): Promise<void> {
  await db
    .prepare("INSERT OR IGNORE INTO users (id, email, created_at) VALUES (?, ?, ?)")
    .bind(id, `${id}@example.test`, "2026-01-01T00:00:00.000Z")
    .run();
}

/** A decodes row for a CareersJob, so the cron can see it as watched. */
export async function seedDecode(
  db: D1Database,
  j: CareersJob,
  o: { id?: string; createdAt: string; status?: string; statusUpdatedAt?: string; hash?: string },
): Promise<string> {
  await seedUser(db);
  const hash = o.hash ?? (await jobHash(j.text));
  const id = o.id ?? `d-${hash.slice(0, 8)}`;
  await db
    .prepare(
      `INSERT INTO decodes (id, user_id, job_hash, company_key, job_url, source, title, company,
         analysis_json, ghost_json, ghost_level, model_analysis, status, status_updated_at, created_at)
       VALUES (?, 'u1', ?, ?, ?, ?, ?, ?, '{}', '{}', 'low', 'm', ?, ?, ?)`,
    )
    .bind(
      id,
      hash,
      normalizeCompany(j.company ?? ""),
      j.url,
      j.source,
      j.title,
      j.company ?? null,
      o.status ?? "saved",
      o.statusUpdatedAt ?? o.createdAt,
      o.createdAt,
    )
    .run();
  return id;
}

export const row = <T>(db: D1Database, sql: string, ...p: unknown[]) =>
  db
    .prepare(sql)
    .bind(...p)
    .first<T>();
