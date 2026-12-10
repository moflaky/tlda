import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "../src/api";
import type { TokenStore } from "../src/lib/storage";

const store: TokenStore = {
  getAccess: async () => "a1",
  getRefresh: async () => "r1",
  set: async () => undefined,
  clear: async () => undefined,
};
const err = (status: number, code: string) =>
  new Response(JSON.stringify({ error: { code, message: "no" } }), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("api.deleteDecode", () => {
  it("sends DELETE /decodes/:id with the bearer", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    await createApiClient({ baseUrl: "http://x/v1", store, fetch: fetch as never }).deleteDecode(
      "d 1",
    );
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://x/v1/decodes/d%201");
    expect(init.method).toBe("DELETE");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer a1");
  });

  it("treats 404 (already gone) as success and surfaces other failures", async () => {
    const api = (r: Response) =>
      createApiClient({ baseUrl: "http://x/v1", store, fetch: (async () => r) as never });
    await expect(api(err(404, "not_found")).deleteDecode("d1")).resolves.toBeUndefined();
    await expect(api(err(500, "model_error")).deleteDecode("d1")).rejects.toBeInstanceOf(ApiError);
  });
});
