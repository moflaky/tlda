// Creates (or finds) the Job Hunt Pass product and its one-time price. TEST MODE ONLY.
// Idempotent: the product has a fixed id and the price is found by lookup_key.
// Reads STRIPE_SECRET_KEY from the environment or apps/api/.dev.vars; never prints it.
import { existsSync, readFileSync } from "node:fs";
import Stripe from "stripe";
import { PASS } from "@tlda/shared";

const PRODUCT_ID = "tlda_job_hunt_pass";
const LOOKUP_KEY = "tlda_job_hunt_pass_usd_v1";

function secretKey(): string {
  if (process.env.STRIPE_SECRET_KEY) return process.env.STRIPE_SECRET_KEY;
  const file = new URL("../.dev.vars", import.meta.url);
  if (existsSync(file)) {
    const m = /^STRIPE_SECRET_KEY=(.+)$/m.exec(readFileSync(file, "utf8"));
    if (m?.[1]) return m[1].trim().replace(/^["']|["']$/g, "");
  }
  throw new Error("STRIPE_SECRET_KEY not set (env or apps/api/.dev.vars)");
}

const key = secretKey();
if (!key.startsWith("sk_test_")) {
  throw new Error("Refusing to run: this script only works with a test-mode key (sk_test_...).");
}
const stripe = new Stripe(key);

async function ensureProduct(): Promise<string> {
  try {
    const p = await stripe.products.retrieve(PRODUCT_ID);
    if (p.active) return p.id;
    await stripe.products.update(PRODUCT_ID, { active: true });
    return PRODUCT_ID;
  } catch (e) {
    if ((e as { code?: string }).code !== "resource_missing") throw e;
  }
  const p = await stripe.products.create({
    id: PRODUCT_ID,
    name: "tl;da Job Hunt Pass",
    description: `${PASS.days} days of the full tl;da. One-time, no subscription.`,
  });
  return p.id;
}

const product = await ensureProduct();
const found = await stripe.prices.list({ lookup_keys: [LOOKUP_KEY], active: true, limit: 1 });
let price = found.data[0];
if (!price) {
  price = await stripe.prices.create({
    product,
    currency: "usd",
    unit_amount: PASS.priceCents, // cents, from plans.ts
    lookup_key: LOOKUP_KEY,
    nickname: `Job Hunt Pass ${PASS.days} days`,
  });
  console.log("created price");
} else {
  console.log("found existing price");
  if (price.unit_amount !== PASS.priceCents || price.currency !== "usd" || price.recurring) {
    throw new Error(`Existing price ${price.id} does not match plans.ts; archive it and re-run.`);
  }
}
console.log(`STRIPE_PRICE_PASS=${price.id}`);
