/**
 * Dev-only fetch proxy for live scripts (`fit:sample`, the fit backfill) on machines whose network refuses
 * the Greenhouse or Lever APIs. Run it on Cloudflare's network, never deployed:
 *   pnpm --filter api fetch-proxy        (wrangler dev --remote, listens on http://localhost:8788)
 * then set FIT_FETCH_PROXY=http://localhost:8788 for the script. GET only, and only to the public
 * job-board API hosts below; the caller's User-Agent is passed through.
 */
const ALLOWED_HOSTS = new Set([
  "boards-api.greenhouse.io",
  "api.lever.co",
  "api.eu.lever.co",
  "api.ashbyhq.com",
]);

export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== "GET") return new Response("GET only", { status: 405 });
    const target = new URL(req.url).searchParams.get("url");
    let url: URL;
    try {
      url = new URL(target ?? "");
    } catch {
      return new Response("missing or bad ?url=", { status: 400 });
    }
    if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname)) {
      return new Response("host not allowed", { status: 403 });
    }
    const ua = req.headers.get("user-agent");
    const upstream = await fetch(url.toString(), {
      headers: { accept: "application/json", ...(ua ? { "user-agent": ua } : {}) },
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") ?? "application/json",
        ...(upstream.headers.get("retry-after")
          ? { "retry-after": upstream.headers.get("retry-after")! }
          : {}),
      },
    });
  },
};
