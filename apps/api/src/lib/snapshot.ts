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

export async function snapshotFor(req: Request, env: Env): Promise<Response | null> {
  if (!env.ASSETS || req.method !== "GET") return null;
  const url = new URL(req.url);
  const path = snapshotPath(url);
  if (!path) return null;
  try {
    const res = await env.ASSETS.fetch(new Request(new URL(path, url.origin)));
    // A missing file comes back as the site's index.html (single-page-application).
    if (!res.ok || !res.headers.get("content-type")?.includes("application/json")) return null;
    return new Response(res.body, {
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
