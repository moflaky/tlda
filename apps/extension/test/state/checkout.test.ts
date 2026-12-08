import { describe, expect, it } from "vitest";
import { CHECKOUT_POLL_MAX_MS, CHECKOUT_POLL_MS } from "../../src/state/store";
import { ME, setup } from "./helpers";

const PASS_ME = {
  ...ME,
  user: { ...ME.user, plan: "pass" as const, passExpiresAt: "2027-02-05T00:00:00Z" },
};
const URL = "https://checkout.stripe.com/c/pay/cs_test_1";

describe("startCheckout (Get the Pass)", () => {
  it("opens the checkout url in a new tab, then updates the plan when /me flips", async () => {
    let polls = 0;
    const t = setup({
      "billing:checkout": () => ({ url: URL }),
      "me:get": () => (++polls >= 3 ? PASS_ME : ME),
    });
    await t.app.startCheckout();
    expect(t.opened).toEqual([URL]);
    expect(t.slept).toEqual([CHECKOUT_POLL_MS, CHECKOUT_POLL_MS, CHECKOUT_POLL_MS]);
    expect(t.state().checkout.status).toBe("paid");
    expect(t.state().me?.user.plan).toBe("pass");
  });

  it("gives up after 60 s of polling", async () => {
    const t = setup({ "billing:checkout": () => ({ url: URL }) }); // /me stays free
    await t.app.startCheckout();
    expect(t.slept).toHaveLength(CHECKOUT_POLL_MAX_MS / CHECKOUT_POLL_MS);
    expect(t.state().checkout.status).toBe("timeout");
    expect(t.state().me?.user.plan ?? "free").toBe("free");
  });

  it("keeps polling through a failed /me poll", async () => {
    let n = 0;
    const t = setup({
      "billing:checkout": () => ({ url: URL }),
      "me:get": () => {
        if (++n === 1) throw new Error("network");
        return PASS_ME;
      },
    });
    await t.app.startCheckout();
    expect(t.state().checkout.status).toBe("paid");
  });

  it("reports an error and opens no tab when the checkout request fails", async () => {
    const t = setup({
      "billing:checkout": () => {
        throw Object.assign(new Error("down"), { code: "service_paused" });
      },
    });
    await t.app.startCheckout();
    expect(t.opened).toEqual([]);
    expect(t.state().checkout).toMatchObject({ status: "error" });
    expect(t.slept).toEqual([]);
  });
});
