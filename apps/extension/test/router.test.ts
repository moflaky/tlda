import { describe, expect, it, vi } from "vitest";
import { createDecodedStore } from "../src/background/decoded";
import { badgeText, createRouter, type Sender } from "../src/background/router";
import { memoryKv } from "../src/lib/kv";
import { PENDING_DECODE_KEY } from "../src/lib/messages";

const EXT = "ext-id";
const me = (n: number) => ({ followUpsDue: n }) as never;

function setup(api: object = {}, clock = { t: 1_000_000 }) {
  const session = memoryKv();
  const decoded = createDecodedStore(memoryKv(), () => clock.t);
  const setBadge = vi.fn();
  const raw = createRouter({
    api: api as never,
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
