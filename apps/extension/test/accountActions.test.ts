import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "../src/api";
import { createDecodedStore } from "../src/background/decoded";
import { createRouter } from "../src/background/router";
import { memoryKv } from "../src/lib/kv";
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
const call = (f: { mock: { calls: unknown[][] } }, i = 0) => f.mock.calls[i]!;
const err = (status: number, code: string) =>
  new Response(JSON.stringify({ error: { code, message: "no" } }), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("api: account actions", () => {
  it("signOut posts the refresh token (no bearer) and clears tokens", async () => {
    const { s, store } = memStore("a1", "r1");
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    const api = createApiClient({ baseUrl: "http://x/v1", store, fetch: fetch as never });
    await api.signOut();
    const [url, init] = call(fetch) as [string, RequestInit];
    expect(url).toBe("http://x/v1/auth/logout");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ refreshToken: "r1" });
    expect(new Headers(init.headers).get("Authorization")).toBeNull();
    expect(s).toEqual({ access: null, refresh: null });
  });

  it("signOut still clears locally when offline or the server errors", async () => {
    for (const fetch of [
      vi.fn(async () => {
        throw new TypeError("offline");
      }),
      vi.fn(async () => err(500, "model_error")),
    ]) {
      const { s, store } = memStore("a1", "r1");
      const api = createApiClient({ baseUrl: "http://x/v1", store, fetch: fetch as never });
      await expect(api.signOut()).resolves.toBeUndefined();
      expect(s).toEqual({ access: null, refresh: null });
    }
  });

  it("signOut without a refresh token makes no request", async () => {
    const { store } = memStore(null, null);
    const fetch = vi.fn();
    await createApiClient({ store, fetch: fetch as never }).signOut();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("deleteAccount sends DELETE /me with the bearer and clears tokens on 204", async () => {
    const { s, store } = memStore("a1", "r1");
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    const api = createApiClient({ baseUrl: "http://x/v1", store, fetch: fetch as never });
    await api.deleteAccount();
    const [url, init] = call(fetch) as [string, RequestInit];
    expect(url).toBe("http://x/v1/me");
    expect(init.method).toBe("DELETE");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer a1");
    expect(s).toEqual({ access: null, refresh: null });
  });

  it("deleteAccount keeps the tokens when the server fails", async () => {
    const { s, store } = memStore("a1", "r1");
    const fetch = vi.fn(async () => err(500, "model_error"));
    const api = createApiClient({ baseUrl: "http://x/v1", store, fetch: fetch as never });
    await expect(api.deleteAccount()).rejects.toBeInstanceOf(ApiError);
    expect(s.refresh).toBe("r1");
  });

  it("exportCsv returns the CSV text; free plans get plan_required", async () => {
    const { store } = memStore("a1", "r1");
    const fetch = vi.fn(async () => new Response("title,company\r\nA,B\r\n", { status: 200 }));
    const api = createApiClient({ baseUrl: "http://x/v1", store, fetch: fetch as never });
    expect(await api.exportCsv()).toBe("title,company\r\nA,B\r\n");
    expect(call(fetch)[0]).toBe("http://x/v1/decodes/export.csv");
    fetch.mockResolvedValueOnce(err(403, "plan_required"));
    await expect(api.exportCsv()).rejects.toMatchObject({ status: 403, code: "plan_required" });
  });
});

describe("router: account actions", () => {
  const EXT = "ext";
  const make = (api: object) => {
    const kv = memoryKv();
    const decoded = createDecodedStore(kv, () => 1);
    const setBadge = vi.fn();
    const handle = createRouter({
      api: api as never,
      googleSignIn: async () => ({}) as never,
      setBadge,
      decoded,
      session: memoryKv(),
      extensionId: EXT,
    });
    return { handle, setBadge, decoded };
  };
  const sender = { id: EXT };

  it("account:delete deletes, forgets decodes and clears the badge", async () => {
    const deleteAccount = vi.fn(async () => undefined);
    const t = make({ deleteAccount });
    await t.decoded.record("https://a.example/jobs/1", {
      decodeId: "d",
      title: "T",
      company: null,
    });
    expect(await t.handle({ type: "account:delete" }, sender)).toEqual({ ok: true, data: null });
    expect(deleteAccount).toHaveBeenCalled();
    expect(await t.decoded.find("https://a.example/jobs/1")).toBeNull();
    expect(t.setBadge).toHaveBeenCalledWith("");
  });

  it("decodes:clear deletes server-side, forgets cached decodes and clears the badge", async () => {
    const clearDecodes = vi.fn(async () => undefined);
    const t = make({ clearDecodes });
    await t.decoded.record("https://a.example/jobs/1", {
      decodeId: "d",
      title: "T",
      company: null,
    });
    expect(await t.handle({ type: "decodes:clear" }, sender)).toEqual({ ok: true, data: null });
    expect(clearDecodes).toHaveBeenCalled();
    expect(await t.decoded.find("https://a.example/jobs/1")).toBeNull();
    expect(t.setBadge).toHaveBeenCalledWith("");
  });

  it("decodes:clear failure keeps the local cache", async () => {
    const t = make({
      clearDecodes: async () => {
        throw new ApiError(500, "model_error", "boom");
      },
    });
    await t.decoded.record("https://a.example/jobs/1", {
      decodeId: "d",
      title: "T",
      company: null,
    });
    expect(await t.handle({ type: "decodes:clear" }, sender)).toMatchObject({ ok: false });
    expect(await t.decoded.find("https://a.example/jobs/1")).not.toBeNull();
  });

  it("account:delete failure leaves local state and returns the error", async () => {
    const t = make({
      deleteAccount: async () => {
        throw new ApiError(500, "model_error", "boom");
      },
    });
    await t.decoded.record("https://a.example/jobs/1", {
      decodeId: "d",
      title: "T",
      company: null,
    });
    expect(await t.handle({ type: "account:delete" }, sender)).toMatchObject({ ok: false });
    expect(await t.decoded.find("https://a.example/jobs/1")).not.toBeNull();
    expect(t.setBadge).not.toHaveBeenCalled();
  });

  it("decodes:export returns the csv; plan_required passes through", async () => {
    const ok = make({ exportCsv: async () => "a,b\r\n" });
    expect(await ok.handle({ type: "decodes:export" }, sender)).toEqual({
      ok: true,
      data: { csv: "a,b\r\n" },
    });
    const free = make({
      exportCsv: async () => {
        throw new ApiError(403, "plan_required", "Pass only");
      },
    });
    expect(await free.handle({ type: "decodes:export" }, sender)).toMatchObject({
      ok: false,
      error: { code: "plan_required" },
    });
  });

  it("auth:signout signs out through the api and clears the badge", async () => {
    const signOut = vi.fn(async () => undefined);
    const t = make({ signOut });
    await t.handle({ type: "auth:signout" }, sender);
    expect(signOut).toHaveBeenCalled();
    expect(t.setBadge).toHaveBeenCalledWith("");
  });
});

describe("api: clearDecodes", () => {
  it("sends DELETE /decodes with the bearer and no body", async () => {
    const { store } = memStore("a1", "r1");
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    const api = createApiClient({ baseUrl: "http://x/v1", store, fetch: fetch as never });
    await api.clearDecodes();
    const [url, init] = call(fetch) as [string, RequestInit];
    expect(url).toBe("http://x/v1/decodes");
    expect(init.method).toBe("DELETE");
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer a1");
  });
});
