import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import { AuthResponseSchema, PASS } from "@tlda/shared";
import { createApp } from "../../src/index";
import { setClock } from "../../src/lib/clock";
import type { CheckoutStripe } from "../../src/billing/stripe";
import { createTestDb, testEnv } from "../helpers/db";

const T0 = "2026-12-07T10:00:00.000Z";
const SECRET = "whsec_test_secret_for_unit_tests";
const PRICE = "price_test_123";
const DAY = 86_400_000;
const plusDays = (iso: string, d: number) => new Date(Date.parse(iso) + d * DAY).toISOString();

let db: D1Database;
let dispose: () => Promise<void>;
const fake: CheckoutStripe = {
  createCustomer: vi.fn(async () => "cus_1"),
  createCheckoutSession: vi.fn(async () => ({
    id: "cs_1",
    url: "https://checkout.stripe.com/c/pay/cs_1",
  })),
};
const app = createApp({ billing: { stripe: () => fake } });
const signer = new Stripe("sk_test_unused");

const env = (over = {}) =>
  testEnv(db, {
    STRIPE_SECRET_KEY: "sk_test_unused",
    STRIPE_WEBHOOK_SECRET: SECRET,
    STRIPE_PRICE_PASS: PRICE,
    ...over,
  });
const call = (path: string, init: RequestInit = {}, over = {}) =>
  app.request(`/v1${path}`, init, env(over));

async function login(email = "a@example.com") {
  const res = await call("/auth/dev", {
    method: "POST",
    body: JSON.stringify({ email }),
    headers: { "content-type": "application/json" },
  });
  const auth = AuthResponseSchema.parse(await res.json());
  const row = await db
    .prepare("SELECT id FROM users WHERE email = ?")
    .bind(email)
    .first<{ id: string }>();
  return { token: auth.accessToken, id: row!.id };
}

const checkoutSession = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  object: "checkout.session",
  payment_status: "paid",
  payment_intent: `pi_${id}`,
  amount_total: PASS.priceCents,
  client_reference_id: null,
  ...over,
});
let evtN = 0;
const event = (type: string, object: unknown, id = `evt_${++evtN}`) =>
  JSON.stringify({ id, object: "event", type, data: { object } });

function webhook(payload: string, opts: { secret?: string; header?: string | null } = {}) {
  const header =
    opts.header !== undefined
      ? opts.header
      : signer.webhooks.generateTestHeaderString({ payload, secret: opts.secret ?? SECRET });
  return call("/webhooks/stripe", {
    method: "POST",
    body: payload,
    headers: header ? { "stripe-signature": header } : {},
  });
}
const passExpiry = async (id: string) =>
  (await db
    .prepare("SELECT pass_expires_at AS p FROM users WHERE id = ?")
    .bind(id)
    .first<{ p: string | null }>())!.p;
const paymentStatus = async (sid: string) =>
  (
    await db
      .prepare("SELECT status FROM payments WHERE checkout_session_id = ?")
      .bind(sid)
      .first<{ status: string }>()
  )?.status;
const count = async (t: string) =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())!.n;

beforeAll(() => ({ db, dispose } = createTestDb()));
afterAll(() => dispose());
beforeEach(async () => {
  setClock(T0);
  vi.clearAllMocks();
  for (const t of ["payments", "stripe_events", "refresh_tokens", "users"])
    await db.prepare(`DELETE FROM ${t}`).run();
});
afterEach(() => setClock());

describe("POST /billing/checkout", () => {
  it("requires sign-in", async () => {
    expect((await call("/billing/checkout", { method: "POST" })).status).toBe(401);
  });

  it("creates a customer once, stores it, and returns the session url", async () => {
    const { token, id } = await login();
    const post = () =>
      call("/billing/checkout", { method: "POST", headers: { authorization: `Bearer ${token}` } });
    const res = await post();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: "https://checkout.stripe.com/c/pay/cs_1" });
    expect(fake.createCheckoutSession).toHaveBeenCalledWith({
      customerId: "cus_1",
      userId: id,
      priceId: PRICE,
      successUrl: "http://localhost/v1/billing/success",
      cancelUrl: "http://localhost/v1/billing/cancel",
    });
    await post();
    expect(fake.createCustomer).toHaveBeenCalledTimes(1); // reused the second time
    const row = await db
      .prepare("SELECT stripe_customer_id AS c FROM users WHERE id = ?")
      .bind(id)
      .first<{ c: string }>();
    expect(row!.c).toBe("cus_1");
  });

  it("is 503 when Stripe isn't configured, and when Stripe fails", async () => {
    const { token } = await login();
    const h = { method: "POST", headers: { authorization: `Bearer ${token}` } };
    expect((await call("/billing/checkout", h, { STRIPE_PRICE_PASS: undefined })).status).toBe(503);
    vi.mocked(fake.createCheckoutSession).mockRejectedValueOnce(new Error("down"));
    expect((await call("/billing/checkout", h)).status).toBe(503);
  });
});

describe("return pages", () => {
  it("serve small server-rendered pages with tokens and a strict CSP", async () => {
    for (const [p, text] of [
      ["success", "You&#39;re all set"],
      ["cancel", "No charge was made"],
    ] as const) {
      const res = await call(`/billing/${p}`);
      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body).toContain("--tl-paper");
      expect(body).toContain('aria-label="tl;da"');
      expect(body).toContain("prefers-color-scheme:dark");
      expect(body.replace("&#39;", "'")).toContain(text.replace("&#39;", "'"));
      expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
      expect(res.headers.get("content-security-policy")).not.toContain("script-src");
    }
  });
});

describe("POST /webhooks/stripe", () => {
  const buy = (userId: string, sid: string, id?: string) =>
    webhook(
      event(
        "checkout.session.completed",
        checkoutSession(sid, { client_reference_id: userId }),
        id,
      ),
    );
  const refund = (sid: string, over: Record<string, unknown> = {}) =>
    webhook(
      event("charge.refunded", {
        id: "ch_" + sid,
        object: "charge",
        payment_intent: "pi_" + sid,
        refunded: true,
        amount_refunded: PASS.priceCents,
        ...over,
      }),
    );

  it("rejects bad, tampered and missing signatures with 400 and no writes", async () => {
    const { id } = await login();
    const payload = event(
      "checkout.session.completed",
      checkoutSession("cs_a", { client_reference_id: id }),
    );
    const signed = signer.webhooks.generateTestHeaderString({ payload, secret: SECRET });
    expect((await webhook(payload, { secret: "whsec_wrong" })).status).toBe(400);
    expect((await webhook(payload, { header: "t=1,v1=bad" })).status).toBe(400);
    expect((await webhook(payload, { header: null })).status).toBe(400);
    expect((await webhook(payload + " ", { header: signed })).status).toBe(400); // body changed after signing
    expect(await count("payments")).toBe(0);
    expect(await count("stripe_events")).toBe(0);
    expect(await passExpiry(id)).toBeNull();
  });

  it("is 503 when the webhook secret is not configured", async () => {
    const res = await call(
      "/webhooks/stripe",
      { method: "POST", body: "{}" },
      { STRIPE_WEBHOOK_SECRET: undefined },
    );
    expect(res.status).toBe(503);
  });

  it("a paid session records the payment and starts a 60-day pass", async () => {
    const { id } = await login();
    expect((await buy(id, "cs_1")).status).toBe(200);
    expect(await passExpiry(id)).toBe(plusDays(T0, PASS.days));
    expect(await paymentStatus("cs_1")).toBe("paid");
    const p = await db
      .prepare("SELECT amount_cents, pass_days, payment_intent_id FROM payments")
      .first<Record<string, unknown>>();
    expect(p).toMatchObject({ amount_cents: 1900, pass_days: 60, payment_intent_id: "pi_cs_1" });
  });

  it("flips /me to the pass plan", async () => {
    const { id, token } = await login();
    await buy(id, "cs_1");
    const me = (await (
      await call("/me", { headers: { authorization: `Bearer ${token}` } })
    ).json()) as {
      user: { plan: string; passExpiresAt: string };
    };
    expect(me.user.plan).toBe("pass");
    expect(me.user.passExpiresAt).toBe(plusDays(T0, 60));
  });

  it("a second purchase extends from the current expiry, not from now", async () => {
    const { id } = await login();
    await buy(id, "cs_1");
    setClock(plusDays(T0, 10));
    await buy(id, "cs_2");
    expect(await passExpiry(id)).toBe(plusDays(T0, 120));
  });

  it("a purchase after the pass lapsed starts from now", async () => {
    const { id } = await login();
    await buy(id, "cs_1");
    setClock(plusDays(T0, 100));
    await buy(id, "cs_2");
    expect(await passExpiry(id)).toBe(plusDays(T0, 160));
  });

  it("a replayed event id is ignored", async () => {
    const { id } = await login();
    expect((await buy(id, "cs_1", "evt_same")).status).toBe(200);
    expect((await buy(id, "cs_1", "evt_same")).status).toBe(200);
    expect(await count("payments")).toBe(1);
    expect(await count("stripe_events")).toBe(1);
    expect(await passExpiry(id)).toBe(plusDays(T0, 60));
  });

  it("an unpaid session is ignored", async () => {
    const { id } = await login();
    const res = await webhook(
      event(
        "checkout.session.completed",
        checkoutSession("cs_u", { client_reference_id: id, payment_status: "unpaid" }),
      ),
    );
    expect(res.status).toBe(200);
    expect(await count("payments")).toBe(0);
    expect(await passExpiry(id)).toBeNull();
  });

  it("a session with no known user (stripe trigger) is acknowledged and ignored", async () => {
    await login();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const ref of [null, "no-such-user"]) {
      const res = await webhook(
        event(
          "checkout.session.completed",
          checkoutSession("cs_x" + ref, { client_reference_id: ref }),
        ),
      );
      expect(res.status).toBe(200);
    }
    expect(await count("payments")).toBe(0);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("a refund marks the payment refunded and takes back that payment's days", async () => {
    const { id } = await login();
    await buy(id, "cs_1");
    await buy(id, "cs_2");
    expect(await passExpiry(id)).toBe(plusDays(T0, 120));
    expect((await refund("cs_2")).status).toBe(200);
    expect(await paymentStatus("cs_2")).toBe("refunded");
    expect(await paymentStatus("cs_1")).toBe("paid");
    expect(await passExpiry(id)).toBe(plusDays(T0, 60));
  });

  it("a refund never takes the pass below now", async () => {
    const { id } = await login();
    await buy(id, "cs_1");
    setClock(plusDays(T0, 50)); // 10 days left, refund wants to take 60
    await refund("cs_1");
    expect(await passExpiry(id)).toBe(plusDays(T0, 50));
  });

  it("an already-lapsed pass is left alone by a refund", async () => {
    const { id } = await login();
    await buy(id, "cs_1");
    setClock(plusDays(T0, 90));
    await refund("cs_1");
    expect(await passExpiry(id)).toBe(plusDays(T0, 60));
  });

  it("a second refund event for the same payment does not subtract twice", async () => {
    const { id } = await login();
    await buy(id, "cs_1");
    await buy(id, "cs_2");
    await refund("cs_2");
    await refund("cs_2");
    expect(await passExpiry(id)).toBe(plusDays(T0, 60));
  });

  it("a partial refund or an unknown charge changes nothing", async () => {
    const { id } = await login();
    await buy(id, "cs_1");
    await refund("cs_1", { refunded: false, amount_refunded: 500 });
    await refund("cs_nope");
    expect(await paymentStatus("cs_1")).toBe("paid");
    expect(await passExpiry(id)).toBe(plusDays(T0, 60));
  });

  it("other event types are acknowledged and recorded", async () => {
    const res = await webhook(event("customer.created", { id: "cus_9", object: "customer" }));
    expect(res.status).toBe(200);
    expect(await count("stripe_events")).toBe(1);
  });

  it("a failure while applying rolls the event id back so Stripe can retry", async () => {
    const { id } = await login();
    await db
      .prepare(
        "INSERT INTO payments (checkout_session_id, user_id, amount_cents, pass_days, status, created_at) VALUES ('cs_dup', ?, 1900, 60, 'paid', ?)",
      )
      .bind(id, T0)
      .run();
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await buy(id, "cs_dup", "evt_fail"); // payments PK collision makes the batch throw
    expect(res.status).toBe(503);
    expect(await count("stripe_events")).toBe(0);
    expect(await passExpiry(id)).toBeNull();
    err.mockRestore();
  });
});
