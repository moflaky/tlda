import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "../src/api";
import { createDecodedStore } from "../src/background/decoded";
import { createRouter } from "../src/background/router";
import { memoryKv } from "../src/lib/kv";
import type { TokenStore } from "../src/lib/storage";

const store: TokenStore = {
  getAccess: async () => "a1",
  getRefresh: async () => "r1",
  set: async () => undefined,
  clear: async () => undefined,
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const req = {
  kind: "bullets" as const,
  tone: "warm" as const,
  resume: { text: "my resume", hash: "a".repeat(64) },
  regenerate: false,
};
const bullets = {
  kind: "bullets",
  bullets: [{ original: "a", rewritten: "b", highlights: ["b"] }],
};

describe("api.tailor", () => {
  it("POSTs the request to /decodes/:id/tailor with the bearer token and parses the result", async () => {
    const fetch = vi.fn(async () => json(200, bullets));
    const api = createApiClient({ baseUrl: "http://x/v1", store, fetch: fetch as never });
    expect(await api.tailor("d 1", req)).toEqual(bullets);
    const call = (fetch.mock.calls as unknown as unknown[][])[0]!;
    expect(call[0]).toBe("http://x/v1/decodes/d%201/tailor");
    const init = call[1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer a1");
    expect(JSON.parse(init.body as string)).toEqual(req);
  });

  it("rejects a response that is not a tailor result", async () => {
    const api = createApiClient({
      baseUrl: "http://x/v1",
      store,
      fetch: (async () => json(200, { kind: "bullets", bullets: "nope" })) as never,
    });
    await expect(api.tailor("d1", req)).rejects.toBeInstanceOf(ApiError);
  });

  it.each([
    [403, "plan_required"],
    [403, "account_flagged"],
    [402, "quota_exceeded"],
    [409, "duplicate"],
    [404, "not_found"],
    [400, "invalid_request"],
    [502, "model_error"],
  ])("surfaces %i %s as an ApiError with the code", async (status, code) => {
    const api = createApiClient({
      baseUrl: "http://x/v1",
      store,
      fetch: (async () =>
        json(status, { error: { code, message: "m", resetsAt: "2026-12-08T00:00:00Z" } })) as never,
    });
    await expect(api.tailor("d1", req)).rejects.toMatchObject({ status, code });
  });
});

describe("router tailor:run", () => {
  const make = (tailor: unknown) =>
    createRouter({
      api: { tailor } as never,
      googleSignIn: (async () => ({})) as never,
      setBadge: vi.fn(),
      decoded: createDecodedStore(memoryKv(), () => 0),
      session: memoryKv(),
      extensionId: "ext",
    });

  it("forwards the decode id and request, and returns the result", async () => {
    const tailor = vi.fn(async () => bullets);
    const handle = make(tailor);
    expect(await handle({ type: "tailor:run", decodeId: "d1", req }, { id: "ext" })).toEqual({
      ok: true,
      data: bullets,
    });
    expect(tailor).toHaveBeenCalledWith("d1", req);
  });

  it("returns API errors with their code and resetsAt", async () => {
    const handle = make(async () => {
      throw new ApiError(402, "quota_exceeded", "limit", "2026-12-08T00:00:00Z");
    });
    expect(await handle({ type: "tailor:run", decodeId: "d1", req }, { id: "ext" })).toEqual({
      ok: false,
      error: {
        code: "quota_exceeded",
        message: "limit",
        resetsAt: "2026-12-08T00:00:00Z",
        status: 402,
      },
    });
  });

  it("rejects other senders", async () => {
    const handle = make(vi.fn());
    expect(await handle({ type: "tailor:run", decodeId: "d1", req }, { id: "evil" })).toMatchObject(
      {
        ok: false,
      },
    );
  });
});
