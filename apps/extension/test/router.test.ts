import { describe, expect, it, vi } from "vitest";
import { badgeText, createRouter } from "../src/background/router";

const me = (n: number) => ({ followUpsDue: n }) as never;

describe("router", () => {
  it("badge text hides zero and caps at 99", () => {
    expect([badgeText(0), badgeText(3), badgeText(150)]).toEqual(["", "3", "99"]);
  });

  it("badge:refresh sets the badge from /me", async () => {
    const setBadge = vi.fn();
    const handle = createRouter({
      api: { me: async () => me(4), isSignedIn: async () => true } as never,
      setBadge,
    });
    expect(await handle({ type: "badge:refresh" })).toMatchObject({ ok: true });
    expect(setBadge).toHaveBeenCalledWith("4");
  });

  it("badge:refresh clears the badge when signed out and returns errors as replies", async () => {
    const setBadge = vi.fn();
    const out = createRouter({ api: { isSignedIn: async () => false } as never, setBadge });
    expect(await out({ type: "badge:refresh" })).toEqual({ ok: true, data: null });
    expect(setBadge).toHaveBeenCalledWith("");
    const bad = createRouter({
      api: {
        me: async () => {
          throw new Error("boom");
        },
      } as never,
      setBadge,
    });
    expect(await bad({ type: "me:get" })).toMatchObject({ ok: false, error: { message: "boom" } });
  });
});
