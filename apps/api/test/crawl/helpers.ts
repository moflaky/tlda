import { readFileSync } from "node:fs";
import {
  detailEndpoint,
  listEndpoint,
  type Board,
  type CompanyRow,
  type Fetcher,
} from "../../src/crawl";

export const fixture = <T = any>(name: string): T =>
  // eslint-disable-line @typescript-eslint/no-explicit-any
  JSON.parse(readFileSync(new URL(`../fixtures/boards/${name}.json`, import.meta.url), "utf8"));

export const GH: Board = { provider: "greenhouse", token: "stripe" };
export const LEVER: Board = { provider: "lever", token: "outreach" };
export const ASHBY: Board = { provider: "ashby", token: "ramp" };

export const listUrl = (b: Board) => listEndpoint(b);
export const detailUrl = (token: string, id: string | number) => detailEndpoint(token, String(id));

/** Mutable route table: URL -> JSON body, a status number, a Response factory, or an Error to throw. */
export type Route = unknown | number | (() => Response) | Error;

export function mockAts(routes: Record<string, Route> = {}) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetch: Fetcher = async (input, init) => {
    calls.push({ url: input, headers: { ...(init?.headers as Record<string, string>) } });
    const hit = routes[input];
    if (hit instanceof Error) throw hit;
    if (hit === undefined) return new Response('{"error":"not found"}', { status: 404 });
    if (typeof hit === "number") return new Response("err", { status: hit });
    if (typeof hit === "function") return (hit as () => Response)();
    return new Response(JSON.stringify(hit), { status: 200 });
  };
  return { fetch, calls, routes };
}

export async function insertCompany(
  db: D1Database,
  board: Board,
  slug = board.token,
): Promise<CompanyRow> {
  await db
    .prepare(
      "INSERT INTO companies (slug, name, ats, board_token, added_at) VALUES (?, ?, ?, ?, '2026-12-01T00:00:00.000Z')",
    )
    .bind(slug, slug, board.provider, board.token)
    .run();
  return (await getCompany(db, slug))!;
}

export const getCompany = (db: D1Database, slug: string) =>
  db
    .prepare(
      "SELECT id, slug, ats, board_token, retired_at, last_status, last_crawled_at, first_ok_at, missing_streak FROM companies WHERE slug = ?",
    )
    .bind(slug)
    .first<CompanyRow>();

export async function newRun(db: D1Database, dispatched = 1, at = "2026-12-10T00:00:00.000Z") {
  const r = await db
    .prepare("INSERT INTO crawl_runs (started_at, companies_dispatched) VALUES (?, ?) RETURNING id")
    .bind(at, dispatched)
    .first<{ id: number }>();
  return r!.id;
}

export const all = async <T = Record<string, unknown>>(
  db: D1Database,
  sql: string,
  ...p: unknown[]
) =>
  (
    await db
      .prepare(sql)
      .bind(...p)
      .all<T>()
  ).results;

export const one = <T = Record<string, unknown>>(db: D1Database, sql: string, ...p: unknown[]) =>
  db
    .prepare(sql)
    .bind(...p)
    .first<T>();
