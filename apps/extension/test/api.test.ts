import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "../src/api";
import type { TokenStore } from "../src/lib/storage";

function memStore(access: string | null, refresh: string | null) {
  const s = { access, refresh };
  const store: TokenStore = {
    getAccess: async () => s.access,
    getRefresh: async () => s.refresh,
    set: async (t) => void Object.assign(s, { access: t.accessToken, refresh: t.refreshToken }),
    clear: async () => void Object.assign(s, { access: null, refresh: null }),
  };
  return { s, store };
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const auth = (a: string, r: string) => ({ accessToken: a, refreshToken: r, user: {} });
const bearer = (call: unknown[]) =>
  new Headers((call[1] as RequestInit).headers).get("Authorization");

describe("api client", () => {
  it("sends the Bearer token to the configured base URL", async () => {
    const { store } = memStore("a1", "r1");
    const fetch = vi.fn(async () => json(200, { ok: 1 }));
    const api = createApiClient({ baseUrl: "http://x/v1/", store, fetch });
    await api.get("/me");
    const call = (fetch.mock.calls as unknown as unknown[][])[0]!;
    expect(call[0]).toBe("http://x/v1/me");
    expect(bearer(call)).toBe("Bearer a1");
  });

  it("on 401 refreshes once, stores the new tokens, and retries", async () => {
    const { s, store } = memStore("old", "r1");
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/auth/refresh")) {
        expect(JSON.parse(init!.body as string)).toEqual({ refreshToken: "r1" });
        return json(200, auth("new", "r2"));
      }
      return new Headers(init!.headers).get("Authorization") === "Bearer new"
        ? json(200, { followUpsDue: 2 })
        : json(401, { error: { code: "unauthorized", message: "expired" } });
    });
    const api = createApiClient({ store, fetch: fetch as never });
    await expect(api.get("/me")).resolves.toEqual({ followUpsDue: 2 });
    expect(s).toMatchObject({ access: "new", refresh: "r2" });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("does not loop: a second 401 after refresh throws ApiError", async () => {
    const { store } = memStore("old", "r1");
    const fetch = vi.fn(async (url: string) =>
      url.endsWith("/auth/refresh")
        ? json(200, auth("new", "r2"))
        : json(401, { error: { code: "unauthorized", message: "nope" } }),
    );
    const api = createApiClient({ store, fetch: fetch as never });
    await expect(api.get("/me")).rejects.toMatchObject({ status: 401, code: "unauthorized" });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("clears tokens when refresh is rejected", async () => {
    const { s, store } = memStore("old", "r1");
    const fetch = vi.fn(async (url: string) =>
      json(401, { error: { code: "unauthorized", message: url } }),
    );
    const api = createApiClient({ store, fetch: fetch as never });
    await expect(api.get("/me")).rejects.toBeInstanceOf(ApiError);
    expect(s).toEqual({ access: null, refresh: null });
  });

  it("shares one refresh across concurrent 401s", async () => {
    const { store } = memStore("old", "r1");
    let refreshes = 0;
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/auth/refresh")) {
        refreshes++;
        return json(200, auth("new", "r2"));
      }
      return new Headers(init!.headers).get("Authorization") === "Bearer new"
        ? json(200, {})
        : json(401, { error: { code: "unauthorized", message: "x" } });
    });
    const api = createApiClient({ store, fetch: fetch as never });
    await Promise.all([api.get("/a"), api.get("/b"), api.get("/c")]);
    expect(refreshes).toBe(1);
  });

  it("maps error bodies to a typed ApiError with resetsAt", async () => {
    const { store } = memStore("a", "r");
    const fetch = vi.fn(async () =>
      json(429, {
        error: { code: "quota_exceeded", message: "limit", resetsAt: "2026-12-08T00:00:00Z" },
      }),
    );
    const api = createApiClient({ store, fetch });
    await expect(api.get("/me")).rejects.toMatchObject({
      status: 429,
      code: "quota_exceeded",
      resetsAt: "2026-12-08T00:00:00Z",
    });
  });

  it("maps network failure to code 'network'", async () => {
    const { store } = memStore("a", "r");
    const api = createApiClient({
      store,
      fetch: vi.fn(async () => Promise.reject(new TypeError("x"))),
    });
    await expect(api.get("/me")).rejects.toMatchObject({ status: 0, code: "network" });
  });

  it("streams decode events over POST", async () => {
    const { store } = memStore("a", "r");
    const body = `event: meta\ndata: {"decodeId":"d"}\n\nevent: done\ndata: {"usage":{}}\n\n`;
    const fetch = vi.fn(
      async () => new Response(body, { headers: { "Content-Type": "text/event-stream" } }),
    );
    const api = createApiClient({ store, fetch });
    const got: string[] = [];
    for await (const e of api.decode({} as never)) got.push(e.event);
    expect(got).toEqual(["meta", "done"]);
    expect(((fetch.mock.calls as unknown as unknown[][])[0]![1] as RequestInit).method).toBe(
      "POST",
    );
  });
});
