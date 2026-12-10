import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api";
import { createDecodedStore } from "../src/background/decoded";
import { badgeText, createRouter, type Sender } from "../src/background/router";
import { memoryKv } from "../src/lib/kv";
import { PENDING_DECODE_KEY } from "../src/lib/messages";

const EXT = "ext-id";
const me = (n: number) => ({ followUpsDue: n }) as never;

function setup(
  api: object = {},
  clock = { t: 1_000_000 },
  googleSignIn: () => Promise<unknown> = async () => ({}),
) {
  const session = memoryKv();
  const decoded = createDecodedStore(memoryKv(), () => clock.t);
  const setBadge = vi.fn();
  const raw = createRouter({
    api: api as never,
    googleSignIn: googleSignIn as never,
    setBadge,
    decoded,
    session,
    extensionId: EXT,
  });
  const handle = (msg: Parameters<typeof raw>[0], sender: Sender = { id: EXT, tabId: 1 }) =>
    raw(msg, sender);
  return { handle, setBadge, session, decoded, clock };
}

describe("router", () => {
  it("badge text hides zero and caps at 99", () => {
    expect([badgeText(0), badgeText(3), badgeText(150)]).toEqual(["", "3", "99"]);
  });

  it("badge:refresh sets the badge from /me", async () => {
    const { handle, setBadge } = setup({ me: async () => me(4), isSignedIn: async () => true });
    expect(await handle({ type: "badge:refresh" })).toMatchObject({ ok: true });
    expect(setBadge).toHaveBeenCalledWith("4");
  });

  it("badge:refresh clears the badge when signed out and returns errors as replies", async () => {
    const out = setup({ isSignedIn: async () => false });
    expect(await out.handle({ type: "badge:refresh" })).toEqual({ ok: true, data: null });
    expect(out.setBadge).toHaveBeenCalledWith("");
    const bad = setup({
      me: async () => {
        throw new Error("boom");
      },
    });
    expect(await bad.handle({ type: "me:get" })).toMatchObject({
      ok: false,
      error: { message: "boom" },
    });
  });

  it("auth:google runs the sign-in flow in the worker and refreshes the badge", async () => {
    const auth = { accessToken: "a" };
    const out = setup(
      { me: async () => me(2), isSignedIn: async () => true },
      undefined,
      async () => auth,
    );
    expect(await out.handle({ type: "auth:google" })).toEqual({ ok: true, data: auth });
    expect(out.setBadge).toHaveBeenCalledWith("2");
    const bad = setup({}, undefined, async () => {
      throw Object.assign(new Error("Sign-in was cancelled."), { code: "cancelled" });
    });
    expect(await bad.handle({ type: "auth:google" })).toMatchObject({
      ok: false,
      error: { message: "Sign-in was cancelled." },
    });
  });

  it("apply:check finds a job decoded within 24 h (URL variants share a key) and not after", async () => {
    const { handle, decoded, clock } = setup();
    await decoded.record("https://www.linkedin.com/jobs/view/3900000001/", {
      decodeId: "d1",
      title: "Designer",
      company: "Fernhill",
    });
    const hit = await handle({
      type: "apply:check",
      url: "https://www.linkedin.com/jobs/search/?currentJobId=3900000001",
    });
    expect(hit).toEqual({
      ok: true,
      data: { decodeId: "d1", title: "Designer", company: "Fernhill", firstTime: true },
    });
    expect(
      await handle({ type: "apply:check", url: "https://www.linkedin.com/jobs/view/999/" }),
    ).toEqual({ ok: true, data: null });
    clock.t += 24 * 3600 * 1000; // exactly 24 h: boundary is inclusive
    expect(
      await handle({ type: "apply:check", url: "https://www.linkedin.com/jobs/view/3900000001/" }),
    ).toMatchObject({ ok: true, data: { decodeId: "d1" } });
    clock.t += 1;
    expect(
      await handle({ type: "apply:check", url: "https://www.linkedin.com/jobs/view/3900000001/" }),
    ).toEqual({ ok: true, data: null });
  });

  it("apply:confirm PATCHes status applied via apply_click_toast and clears the first-time note", async () => {
    const setStatus = vi.fn(async () => ({ id: "d1", status: "applied" }));
    const { handle, decoded } = setup({ setStatus });
    await decoded.record("https://jobs.example.com/a", {
      decodeId: "d1",
      title: "T",
      company: null,
    });
    expect(await handle({ type: "apply:confirm", decodeId: "d1" })).toMatchObject({ ok: true });
    expect(setStatus).toHaveBeenCalledWith("d1", { status: "applied", via: "apply_click_toast" });
    const again = await handle({ type: "apply:check", url: "https://jobs.example.com/a" });
    expect(again).toMatchObject({ ok: true, data: { firstTime: false } });
  });

  it("decode:request leaves the job for the panel, keyed by the sender's tab", async () => {
    const { handle, session } = setup();
    await handle({ type: "decode:request", job: null, open: true }, { id: EXT, tabId: 7 });
    expect(await session.get(PENDING_DECODE_KEY)).toEqual({ tabId: 7, job: null });
    expect(
      await handle({ type: "decode:request", job: null, open: false }, { id: EXT }),
    ).toMatchObject({ ok: false });
  });

  it("rejects other extensions and requires a tab for content-only messages", async () => {
    const { handle } = setup({ me: async () => me(0), isSignedIn: async () => true });
    expect(await handle({ type: "me:get" }, { id: "other", tabId: 1 })).toMatchObject({
      ok: false,
      error: { message: "Unknown sender" },
    });
    expect(await handle({ type: "me:get" }, {})).toMatchObject({ ok: false });
    for (const msg of [
      { type: "apply:check", url: "https://x.test/" },
      { type: "apply:confirm", decodeId: "d" },
      { type: "decode:request", job: null, open: false },
    ] as const) {
      expect(await handle(msg, { id: EXT })).toMatchObject({
        ok: false,
        error: { message: "Message must come from a tab" },
      });
    }
    // Panel messages need no tab.
    expect(await handle({ type: "me:get" }, { id: EXT })).toMatchObject({ ok: true });
  });
});

describe("router: panel reads and status writes", () => {
  it("proxies tracker reads through the worker with the filters as a query string", async () => {
    const listDecodes = vi.fn(async () => ({ items: [], nextCursor: null }));
    const getDecode = vi.fn(async () => ({}));
    const followUps = vi.fn(async () => []);
    const { handle } = setup({ listDecodes, getDecode, followUps });
    await handle({ type: "decodes:list", query: { status: "applied", minScore: 70, q: "acme" } });
    expect(listDecodes).toHaveBeenLastCalledWith("q=acme&status=applied&minScore=70");
    await handle({ type: "decodes:list", query: {} });
    expect(listDecodes).toHaveBeenLastCalledWith("");
    await handle({ type: "decodes:get", id: "a/b" });
    expect(getDecode).toHaveBeenLastCalledWith("a/b");
    await handle({ type: "followups:get" });
    expect(followUps).toHaveBeenCalledTimes(1);
  });

  it("status:set posts the request and refreshes the badge", async () => {
    const setStatus = vi.fn(async () => ({ id: "d1" }));
    const { handle, setBadge } = setup({
      setStatus,
      isSignedIn: async () => true,
      me: async () => me(2),
    });
    const req = { status: "interviewing", via: "followup_card" } as const;
    expect(await handle({ type: "status:set", decodeId: "d1", req })).toMatchObject({ ok: true });
    expect(setStatus).toHaveBeenCalledWith("d1", req);
    expect(setBadge).toHaveBeenCalledWith("2");
  });

  it("billing:checkout asks the API for a Checkout url", async () => {
    const checkout = vi.fn(async () => ({ url: "https://checkout.stripe.com/x" }));
    const { handle } = setup({ checkout });
    expect(await handle({ type: "billing:checkout" })).toEqual({
      ok: true,
      data: { url: "https://checkout.stripe.com/x" },
    });
  });

  it("me:update PATCHes the sharing flag, refreshes the badge and returns the fresh /me", async () => {
    const updateMe = vi.fn(async () => me(2));
    const { handle, setBadge } = setup({ updateMe });
    expect(await handle({ type: "me:update", shareOutcomes: false })).toEqual({
      ok: true,
      data: me(2),
    });
    expect(updateMe).toHaveBeenCalledWith({ shareOutcomes: false });
    expect(setBadge).toHaveBeenCalledWith("2");
  });

  it("me:update failures come back as error replies", async () => {
    const { handle } = setup({
      updateMe: async () => {
        throw new ApiError(400, "invalid_request", "Invalid request");
      },
    });
    expect(await handle({ type: "me:update", shareOutcomes: true })).toMatchObject({
      ok: false,
      error: { code: "invalid_request" },
    });
  });

  it("demo:get goes through the unauthenticated demo call", async () => {
    const demo = vi.fn(async () => ({}));
    const { handle } = setup({ demo });
    expect(await handle({ type: "demo:get" })).toMatchObject({ ok: true });
    expect(demo).toHaveBeenCalledTimes(1);
  });

  it("a malformed-payload ApiError reaches the panel as a clean error reply", async () => {
    const demo = async () => {
      throw new ApiError(200, "model_error", "bad shape");
    };
    const { handle } = setup({ demo });
    expect(await handle({ type: "demo:get" })).toEqual({
      ok: false,
      error: { code: "model_error", message: "bad shape", resetsAt: undefined, status: 200 },
    });
  });
});

describe("router: decodes:delete retry list", () => {
  it("clears the id from the user’s retry list once the request is confirmed, and keeps it on failure", async () => {
    const { memoryKv } = await import("../src/lib/kv");
    const { trackPendingDelete, pendingDeletesFor } = await import("../src/state/pendingDeletes");
    const local = memoryKv();
    await trackPendingDelete(local, "u1", "d1", true);
    await trackPendingDelete(local, "u1", "d2", true);
    const ok = vi.fn(async () => undefined);
    const mk = (deleteDecode: () => Promise<void>) =>
      createRouter({
        api: { deleteDecode, isSignedIn: async () => false } as never,
        googleSignIn: (async () => ({})) as never,
        setBadge: vi.fn(),
        decoded: createDecodedStore(memoryKv(), () => 0),
        session: memoryKv(),
        local,
        extensionId: EXT,
      });
    await mk(ok)({ type: "decodes:delete", id: "d1", userId: "u1" }, { id: EXT });
    expect(await pendingDeletesFor(local, "u1")).toEqual(["d2"]);
    const failing = await mk(async () => {
      throw new Error("down");
    })({ type: "decodes:delete", id: "d2", userId: "u1" }, { id: EXT });
    expect(failing).toMatchObject({ ok: false });
    expect(await pendingDeletesFor(local, "u1")).toEqual(["d2"]);
  });
});
