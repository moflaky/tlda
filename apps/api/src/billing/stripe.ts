import Stripe from "stripe";
import type { Env } from "../env";

/** The two Stripe calls checkout needs. Tests pass a fake; production uses the SDK. */
export interface CheckoutStripe {
  createCustomer(p: { email: string; userId: string }): Promise<string>;
  createCheckoutSession(p: {
    customerId: string;
    userId: string;
    priceId: string;
    successUrl: string;
    cancelUrl: string;
  }): Promise<{ id: string; url: string }>;
}

/** Workers-safe Stripe client: fetch http client, no Node sockets. */
export function stripeClient(env: Pick<Env, "STRIPE_SECRET_KEY">, fetchImpl?: typeof fetch) {
  return new Stripe(env.STRIPE_SECRET_KEY ?? "sk_test_unset", {
    httpClient: Stripe.createFetchHttpClient(fetchImpl),
  });
}

export function sdkCheckoutStripe(env: Env, fetchImpl?: typeof fetch): CheckoutStripe {
  const stripe = stripeClient(env, fetchImpl);
  return {
    async createCustomer({ email, userId }) {
      const c = await stripe.customers.create({ email, metadata: { user_id: userId } });
      return c.id;
    },
    async createCheckoutSession(p) {
      const s = await stripe.checkout.sessions.create({
        mode: "payment",
        customer: p.customerId,
        client_reference_id: p.userId,
        line_items: [{ price: p.priceId, quantity: 1 }],
        success_url: p.successUrl,
        cancel_url: p.cancelUrl,
        metadata: { user_id: p.userId },
      });
      if (!s.url) throw new Error("stripe returned no checkout url");
      return { id: s.id, url: s.url };
    },
  };
}

/** Verifies the signature on the raw body (SubtleCrypto, so it works in Workers). */
export async function verifyStripeEvent(
  env: Env,
  rawBody: string,
  signature: string,
): Promise<Stripe.Event> {
  const stripe = stripeClient(env);
  return stripe.webhooks.constructEventAsync(
    rawBody,
    signature,
    env.STRIPE_WEBHOOK_SECRET ?? "",
    undefined,
    Stripe.createSubtleCryptoProvider(),
  );
}

export type StripeEvent = Stripe.Event;
