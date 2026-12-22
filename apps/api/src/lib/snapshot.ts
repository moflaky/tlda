import type { CompaniesPage } from "@tlda/shared";
import type { Env } from "../env";

/**
 * Saved API answers for when D1 refuses queries (the free daily row limit). `scripts/snapshot.ts` writes them into
 * the site build, so they are ordinary static assets. Without a snapshot in the deploy nothing changes.
 */

/** Query params each route is saved with. Any other param (a search, a cursor) has no snapshot. */
const PARAMS = ["role", "state", "remote"];

/** Asset path of a `/v1/...` URL, or null when it can have no snapshot. Shared with the script that writes them. */
export function snapshotPath(url: URL): string | null {
  const m = /^\/v1\/([a-z0-9_-]+(?:\/[a-z0-9_-]+)*)$/i.exec(url.pathname);
  if (!m) return null;
  const params = [...url.searchParams].sort(([a], [b]) => a.localeCompare(b));
  if (params.some(([k, v]) => !PARAMS.includes(k) || !/^[a-z0-9_]+$/i.test(v))) return null;
  return `/snapshot/${[m[1]!.replace(/\//g, "."), ...params.flat()].join(".")}.json`;
}

/** Postings are saved this many ids to a file: one file each would pass the free limit of 20,000 assets. */
const POSTINGS_PER_FILE = 100;
const SEARCH_LIMIT = 50;

export interface Bundled {
  file: string;
  key: string;
}

/** Answers saved many to a file, as `{ key: answer }`: one posting, or one page of a company's postings. */
export function bundledPath(url: URL): Bundled | null {
  const posting = /^\/v1\/postings\/(\d{1,12})$/.exec(url.pathname);
  if (posting) {
    const n = Math.floor(Number(posting[1]) / POSTINGS_PER_FILE);
    return { file: `/snapshot/postings/${n}.json`, key: String(Number(posting[1])) };
  }
  const list = /^\/v1\/companies\/([a-z0-9_-]+)\/postings$/i.exec(url.pathname);
  if (!list) return null;
  const q = url.searchParams;
  const key = [q.get("status") ?? "open", q.get("age") ?? "", q.get("cursor") ?? ""].join("|");
  return { file: `/snapshot/company-postings/${list[1]}.json`, key };
}

export const ALL_COMPANIES = "/snapshot/all-companies.json";

/** The same match as `GET /v1/companies?q=`, over the saved list (already in name order). */
export function searchCompanies(all: CompaniesPage["items"], q: string): CompaniesPage {
  const term = q.trim().toLowerCase();
  const items = all.filter((c) => c.name.toLowerCase().includes(term) || c.slug.includes(term));
  return { items: items.slice(0, SEARCH_LIMIT), next_cursor: null };
}

async function readAsset(env: Env, origin: string, path: string): Promise<Response | null> {
  const res = await env.ASSETS!.fetch(new Request(new URL(path, origin)));
  // A missing file comes back as the site's index.html (single-page-application).
  return res.ok && res.headers.get("content-type")?.includes("application/json") ? res : null;
}

async function savedBody(url: URL, env: Env): Promise<BodyInit | null> {
  const bundled = bundledPath(url);
  if (bundled) {
    const res = await readAsset(env, url.origin, bundled.file);
    const answers = res ? await res.json<Record<string, unknown>>() : {};
    return Object.hasOwn(answers, bundled.key) ? JSON.stringify(answers[bundled.key]) : null;
  }
  const term = url.searchParams.get("q")?.trim();
  if (
    url.pathname === "/v1/companies" &&
    term &&
    term.length <= 60 &&
    url.searchParams.size === 1
  ) {
    const res = await readAsset(env, url.origin, ALL_COMPANIES);
    return res
      ? JSON.stringify(searchCompanies(await res.json<CompaniesPage["items"]>(), term))
      : null;
  }
  const path = snapshotPath(url);
  return path ? ((await readAsset(env, url.origin, path))?.body ?? null) : null;
}

export async function snapshotFor(req: Request, env: Env): Promise<Response | null> {
  if (!env.ASSETS || req.method !== "GET") return null;
  try {
    const body = await savedBody(new URL(req.url), env);
    if (!body) return null;
    return new Response(body, {
      headers: {
        "content-type": "application/json; charset=UTF-8",
        "cache-control": "public, max-age=300",
        "x-snapshot": "1",
      },
    });
  } catch {
    return null;
  }
}
