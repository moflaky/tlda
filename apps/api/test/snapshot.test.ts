import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/index";
import type { Env } from "../src/env";
import { snapshotPath } from "../src/lib/snapshot";
import { createTestDb, testEnv } from "./helpers/db";

const at = (p: string) => snapshotPath(new URL(p, "https://tlda.app"));
const brokenDb = {
  prepare: () => {
    throw new Error("D1 daily row read limit");
  },
} as unknown as D1Database;

/** Like Workers assets with single-page-application: an unknown path is index.html with a 200. */
function assets(files: Record<string, string>) {
  const fetch = vi.fn(async (req: Request) => {
    const body = files[new URL(req.url).pathname];
    return new Response(body ?? "<html>", {
      headers: { "content-type": body ? "application/json" : "text/html" },
    });
  });
  return { fetch } as unknown as Fetcher & { fetch: typeof fetch };
}
const app = createApp({ cache: null, limiter: null });
const get = (path: string, env: Env) => app.request(path, {}, env);

afterEach(() => vi.restoreAllMocks());

describe("snapshotPath", () => {
  it("names a file per path and known params, in any order", () => {
    expect(at("/v1/fit/index/remote-1")).toBe("/snapshot/fit.index.remote-1.json");
    expect(at("/v1/pay?state=CA&role=data")).toBe("/snapshot/pay.role.data.state.CA.json");
    expect(at("/v1/pay?role=data&state=CA")).toBe(at("/v1/pay?state=CA&role=data"));
  });
  it("has none for searches, odd values or other paths", () => {
    expect(at("/v1/companies?q=acme")).toBeNull();
    expect(at("/v1/pay?role=../x")).toBeNull();
    expect(at("/company/acme")).toBeNull();
  });
});

describe("when D1 fails", () => {
  it("serves the saved answer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ASSETS = assets({ "/snapshot/fit.index.json": '{"parts":[]}' });
    const res = await get("/v1/fit/index", { ...testEnv(brokenDb), ASSETS });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-snapshot")).toBe("1");
    expect(res.headers.get("content-security-policy")).toBeTruthy();
    expect(await res.json()).toEqual({ parts: [] });
  });
  it("is still a 503 without a saved answer, or for a search", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const env = { ...testEnv(brokenDb), ASSETS: assets({ "/snapshot/companies.json": "{}" }) };
    expect((await get("/v1/pulse", env)).status).toBe(503);
    expect((await get("/v1/companies?q=acme", env)).status).toBe(503);
  });
});

it("a working database never touches the snapshot", async () => {
  const t = createTestDb();
  const ASSETS = assets({ "/snapshot/leaderboards.json": '{"old":true}' });
  const res = await get("/v1/leaderboards", { ...testEnv(t.db), ASSETS });
  expect(res.headers.get("x-snapshot")).toBeNull();
  expect(ASSETS.fetch).not.toHaveBeenCalled();
  await t.dispose();
});
