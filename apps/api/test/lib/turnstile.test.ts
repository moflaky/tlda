import { describe, expect, it, vi } from "vitest";
import { SITEVERIFY_URL, verifyTurnstile } from "../../src/lib/turnstile";

const ok = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("verifyTurnstile", () => {
  it("is true only when siteverify says success: true", async () => {
    const f = ok({ success: true });
    expect(await verifyTurnstile(f as unknown as typeof fetch, "secret", "tok", "1.2.3.4")).toBe(
      true,
    );
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(SITEVERIFY_URL);
    const body = init.body as URLSearchParams;
    expect(body.get("secret")).toBe("secret");
    expect(body.get("response")).toBe("tok");
    expect(body.get("remoteip")).toBe("1.2.3.4");
  });

  it("fails closed on success false, truthy non-true, bad status, bad JSON and network errors", async () => {
    for (const f of [
      ok({ success: false }),
      ok({ success: "true" }),
      ok({ success: true }, 500),
      vi.fn(async () => new Response("not json")),
      vi.fn(async () => {
        throw new Error("offline");
      }),
    ]) {
      expect(await verifyTurnstile(f as unknown as typeof fetch, "secret", "tok")).toBe(false);
    }
  });

  it("does not call out without a secret or a token", async () => {
    const f = ok({ success: true });
    expect(await verifyTurnstile(f as unknown as typeof fetch, undefined, "tok")).toBe(false);
    expect(await verifyTurnstile(f as unknown as typeof fetch, "secret", undefined)).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
});
