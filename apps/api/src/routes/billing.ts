import { Hono, type Context } from "hono";
import type { AuthedEnv, Env } from "../env";
import { requireUser } from "../auth/middleware";
import { newNonce } from "../auth/state";
import { billingPageCsp, renderCheckoutCancelled, renderCheckoutDone } from "../billing/pages";
import {
  sdkCheckoutStripe,
  verifyStripeEvent,
  type CheckoutStripe,
  type StripeEvent,
} from "../billing/stripe";
import { handleStripeEvent } from "../billing/webhook";
import { apiError } from "../lib/errors";

export interface BillingDeps {
  /** Checkout calls to Stripe. Tests inject a fake; default is the SDK over fetch. */
  stripe?: (env: Env) => CheckoutStripe;
  /** Signature check. Tests can leave this alone and sign payloads with the test secret. */
  verify?: (env: Env, raw: string, sig: string) => Promise<StripeEvent>;
}

function page(c: Context, render: (nonce: string) => string) {
  const nonce = newNonce();
  return c.body(render(nonce), 200, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": billingPageCsp(nonce),
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  });
}

export function billingRoutes(deps: BillingDeps = {}) {
  const r = new Hono<AuthedEnv>();
  const stripeFor = deps.stripe ?? ((env: Env) => sdkCheckoutStripe(env));
  const verify = deps.verify ?? verifyStripeEvent;

  r.post("/billing/checkout", requireUser, async (c) => {
    const env = c.env;
    if (!env.STRIPE_SECRET_KEY || !env.STRIPE_PRICE_PASS) {
      return apiError(c, "service_paused", "Checkout isn't available right now", 503);
    }
    const user = c.var.user;
    const stripe = stripeFor(env);
    try {
      let row = await env.DB.prepare("SELECT stripe_customer_id AS id FROM users WHERE id = ?")
        .bind(user.id)
        .first<{ id: string | null }>();
      let customerId = row?.id ?? null;
      if (!customerId) {
        customerId = await stripe.createCustomer({ email: user.email, userId: user.id });
        await env.DB.prepare(
          "UPDATE users SET stripe_customer_id = ? WHERE id = ? AND stripe_customer_id IS NULL",
        )
          .bind(customerId, user.id)
          .run();
        row = await env.DB.prepare("SELECT stripe_customer_id AS id FROM users WHERE id = ?")
          .bind(user.id)
          .first<{ id: string | null }>();
        customerId = row?.id ?? customerId;
      }
      const origin = new URL(c.req.url).origin;
      const session = await stripe.createCheckoutSession({
        customerId,
        userId: user.id,
        priceId: env.STRIPE_PRICE_PASS,
        successUrl: `${origin}/v1/billing/success`,
        cancelUrl: `${origin}/v1/billing/cancel`,
      });
      return c.json({ url: session.url });
    } catch (e) {
      console.error("checkout failed", e instanceof Error ? e.name : "unknown");
      return apiError(c, "service_paused", "Checkout isn't available right now", 503);
    }
  });

  r.get("/billing/success", (c) => page(c, renderCheckoutDone));
  r.get("/billing/cancel", (c) => page(c, renderCheckoutCancelled));

  r.post("/webhooks/stripe", async (c) => {
    if (!c.env.STRIPE_WEBHOOK_SECRET) {
      return apiError(c, "service_paused", "Webhook isn't configured", 503);
    }
    const raw = await c.req.text(); // signature is over the exact bytes
    const sig = c.req.header("stripe-signature");
    if (!sig) return apiError(c, "invalid_request", "Missing signature", 400);
    let event: StripeEvent;
    try {
      event = await verify(c.env, raw, sig);
    } catch {
      return apiError(c, "invalid_request", "Invalid signature", 400);
    }
    const outcome = await handleStripeEvent(c.env.DB, event);
    console.log("stripe event", event.id, event.type, outcome);
    return c.json({ received: true });
  });

  return r;
}
