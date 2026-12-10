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
const user = {
  id: "u1",
  email: "a@example.com",
  plan: "free",
  passExpiresAt: null,
  shareOutcomes: true,
  contributor: false,
};
const auth = (a: string, r: string) => ({ accessToken: a, refreshToken: r, user });
const usage = { used: 0, limit: 3, period: "2026-12-07", resetsAt: "2026-12-08T00:00:00Z" };
const meBody = (n: number) => ({ user, usage, tailorUsage: null, followUpsDue: n });
const bearer = (call: unknown[]) =>
  new Headers((call[1] as RequestInit).headers).get("Authorization");

describe("api client", () => {
  it("sends the Bearer token to the configured base URL", async () => {
    const { store } = memStore("a1", "r1");
    const fetch = vi.fn(async () => json(200, meBody(0)));
    const api = createApiClient({ baseUrl: "http://x/v1/", store, fetch });
    await api.me();
    const call = (fetch.mock.calls as unknown as unknown[][])[0]!;
    expect(call[0]).toBe("http://x/v1/me");
    expect(bearer(call)).toBe("Bearer a1");
  });

  it("updateMe PATCHes { shareOutcomes } with the bearer token and parses /me", async () => {
    const { store } = memStore("a1", "r1");
    const fetch = vi.fn(async () => json(200, meBody(0)));
    const api = createApiClient({ baseUrl: "http://x/v1", store, fetch: fetch as never });
    expect((await api.updateMe({ shareOutcomes: false })).user.id).toBe("u1");
    const call = (fetch.mock.calls as unknown as unknown[][])[0]!;
    expect(call[0]).toBe("http://x/v1/me");
    expect((call[1] as RequestInit).method).toBe("PATCH");
    expect(JSON.parse((call[1] as RequestInit).body as string)).toEqual({ shareOutcomes: false });
    expect(bearer(call)).toBe("Bearer a1");
  });

  it("checkout POSTs with the bearer token and returns the Stripe url", async () => {
    const { store } = memStore("a1", "r1");
    const fetch = vi.fn(async () => json(200, { url: "https://checkout.stripe.com/c/pay/cs_1" }));
    const api = createApiClient({ baseUrl: "http://x/v1", store, fetch: fetch as never });
    expect(await api.checkout()).toEqual({ url: "https://checkout.stripe.com/c/pay/cs_1" });
    const call = (fetch.mock.calls as unknown as unknown[][])[0]!;
    expect(call[0]).toBe("http://x/v1/billing/checkout");
    expect((call[1] as RequestInit).method).toBe("POST");
    expect(bearer(call)).toBe("Bearer a1");
    fetch.mockResolvedValueOnce(json(200, { url: "javascript:alert(1)" }));
    await expect(api.checkout()).rejects.toBeInstanceOf(ApiError);
    fetch.mockResolvedValueOnce(json(200, { url: "https://evil.example/checkout.stripe.com/" }));
    await expect(api.checkout()).rejects.toBeInstanceOf(ApiError);
  });

  it("on 401 refreshes once, stores the new tokens, and retries", async () => {
    const { s, store } = memStore("old", "r1");
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/auth/refresh")) {
        expect(JSON.parse(init!.body as string)).toEqual({ refreshToken: "r1" });
        return json(200, auth("new", "r2"));
      }
      return new Headers(init!.headers).get("Authorization") === "Bearer new"
        ? json(200, meBody(2))
        : json(401, { error: { code: "unauthorized", message: "expired" } });
    });
    const api = createApiClient({ store, fetch: fetch as never });
    await expect(api.me()).resolves.toMatchObject({ followUpsDue: 2 });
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
    await expect(api.me()).rejects.toMatchObject({ status: 401, code: "unauthorized" });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("clears tokens when refresh is rejected", async () => {
    const { s, store } = memStore("old", "r1");
    const fetch = vi.fn(async (url: string) =>
      json(401, { error: { code: "unauthorized", message: url } }),
    );
    const api = createApiClient({ store, fetch: fetch as never });
    await expect(api.me()).rejects.toBeInstanceOf(ApiError);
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
        ? json(200, meBody(0))
        : json(401, { error: { code: "unauthorized", message: "x" } });
    });
    const api = createApiClient({ store, fetch: fetch as never });
    await Promise.all([api.me(), api.me(), api.me()]);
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
    await expect(api.me()).rejects.toMatchObject({
      status: 429,
      code: "quota_exceeded",
      resetsAt: "2026-12-08T00:00:00Z",
    });
  });

  it("turns a malformed payload into a clean model_error instead of throwing a TypeError", async () => {
    const { store } = memStore("a", "r");
    const bad = (body: unknown) =>
      createApiClient({ store, fetch: vi.fn(async () => json(200, body)) });
    const clean = { code: "model_error", name: "ApiError" };
    await expect(bad({ items: "nope", nextCursor: null }).listDecodes("")).rejects.toMatchObject(
      clean,
    );
    await expect(bad({ items: [], nextCursor: 5 }).listDecodes("")).rejects.toMatchObject(clean);
    await expect(bad({ id: "x" }).getDecode("x")).rejects.toMatchObject(clean);
    await expect(bad({ nope: 1 }).followUps()).rejects.toMatchObject(clean);
    await expect(bad(null).demo()).rejects.toMatchObject(clean);
    await expect(bad({ followUpsDue: 1 }).me()).rejects.toMatchObject(clean);
    await expect(
      bad({ id: "d" }).setStatus("d", { status: "applied" } as never),
    ).rejects.toMatchObject(clean);
    await expect(bad({ accessToken: 1 }).devSignIn("a@b.co")).rejects.toMatchObject(clean);
    const notJson = createApiClient({ store, fetch: vi.fn(async () => new Response("<html>")) });
    await expect(notJson.me()).rejects.toMatchObject(clean);
    expect(await bad({ items: [], nextCursor: null }).listDecodes("q=a")).toEqual({
      items: [],
      nextCursor: null,
    });
  });

  it("a malformed refresh response signs the refresh off without storing anything", async () => {
    const { s, store } = memStore("old", "r1");
    const fetch = vi.fn(async (url: string) =>
      url.endsWith("/auth/refresh")
        ? json(200, { accessToken: "x" })
        : json(401, { error: { code: "unauthorized", message: "x" } }),
    );
    const api = createApiClient({ store, fetch: fetch as never });
    await expect(api.me()).rejects.toMatchObject({ status: 401 });
    expect(s.access).toBe("old");
  });

  it("maps network failure to code 'network'", async () => {
    const { store } = memStore("a", "r");
    const api = createApiClient({
      store,
      fetch: vi.fn(async () => Promise.reject(new TypeError("x"))),
    });
    await expect(api.me()).rejects.toMatchObject({ status: 0, code: "network" });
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

describe("refresh when the connection drops", () => {
  it("a network failure during refresh is a network error, not a sign-out", async () => {
    const { s, store } = memStore("old", "r1");
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith("/auth/refresh")) throw new TypeError("Failed to fetch");
      return json(401, { error: { code: "unauthorized", message: "expired" } });
    });
    const api = createApiClient({ store, fetch: fetch as never });
    await expect(api.me()).rejects.toMatchObject({ code: "network" });
    expect(s).toMatchObject({ access: "old", refresh: "r1" }); // still signed in
  });
});

describe("refresh: only a refusal signs the user out", () => {
  const run = async (status: number) => {
    const { s, store } = memStore("old", "r1");
    const fetch = vi.fn(async (url: string) =>
      url.endsWith("/auth/refresh")
        ? json(status, { error: { code: "unauthorized", message: "x" } })
        : json(401, { error: { code: "unauthorized", message: "expired" } }),
    );
    const err = await createApiClient({ store, fetch: fetch as never })
      .me()
      .catch((e) => e);
    return { s, err };
  };

  it.each([401, 403])("%i clears the tokens (refused)", async (status) => {
    const { s, err } = await run(status);
    expect(err).toMatchObject({ code: "unauthorized" });
    expect(s).toMatchObject({ access: null, refresh: null });
  });

  it.each([500, 502, 503, 429])(
    "%i keeps the tokens and is retryable (network-like), not a sign-out",
    async (status) => {
      const { s, err } = await run(status);
      expect(err).toMatchObject({ code: "network", status });
      expect(s).toMatchObject({ access: "old", refresh: "r1" });
    },
  );
});
