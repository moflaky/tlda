/**
 * P2-12, part 1: a real Stripe test-mode purchase. A free user opens "Get the Pass" in the panel,
 * Stripe's hosted Checkout takes the published test card 4242 4242 4242 4242, the success page
 * (served by the API, billing/pages.ts) loads, `stripe listen` forwards checkout.session.completed
 * to the Worker, and the Worker's local D1 gets pass_expires_at; the panel flips to Pass.
 *
 * Needs the developer's `wrangler dev` (default :8787, Stripe test keys) and `stripe listen
 * --forward-to localhost:8787/v1/webhooks/stripe`; see support/stripe.ts. When either is missing
 * the test skips with the reason (and, if the webhook never arrives, says `stripe listen`).
 * Set E2E_REQUIRE_STRIPE=1 (CI, pre-release) to make every one of those skips a failure instead.
 * Test mode only: the key's mode is the account's, and the card is Stripe's published test card.
 */
import type { Frame, Locator, Page } from "@playwright/test";
import { expect, test } from "../support/test";
import { ExternalApi, localD1Row, sqlString, stripeSkipReason } from "../support/stripe";
import { onboard } from "../support/panel";

/** A missing prerequisite skips the test, or fails it when E2E_REQUIRE_STRIPE=1. */
function skipOrFail(condition: boolean, reason: string): void {
  if (!condition) return;
  if (process.env.E2E_REQUIRE_STRIPE === "1") throw new Error(reason);
  test.skip(true, reason);
}

const WEBHOOK_WAIT_MS = 45_000;

/** First visible match of `pick` in the page or in whichever iframe Checkout put it. */
async function inAnyFrame(page: Page, what: string, pick: (f: Frame) => Locator): Promise<Locator> {
  let found: Locator | null = null;
  await expect
    .poll(
      async () => {
        for (const frame of page.frames()) {
          const loc = pick(frame).first();
          if (await loc.isVisible().catch(() => false)) {
            found = loc;
            return true;
          }
        }
        return false;
      },
      { timeout: 60_000, message: `Checkout: ${what} never appeared` },
    )
    .toBe(true);
  return found!;
}

const named = (name: string) => (f: Frame) => f.locator(`input[name="${name}"]`);

async function fillCheckout(page: Page): Promise<void> {
  await page.waitForLoadState("domcontentloaded");
  // Card sits behind an accordion on this layout; the fields only exist once it is chosen.
  const card = await inAnyFrame(page, "the Card method", (f) =>
    f.getByRole("button", { name: "Card", exact: true }),
  );
  await card.click();
  await (await inAnyFrame(page, "card number", named("number"))).fill("4242 4242 4242 4242");
  await (await inAnyFrame(page, "card expiry", named("expiry"))).fill("12 / 34");
  await (await inAnyFrame(page, "card cvc", named("cvc"))).fill("123");
  // Optional fields, depending on the account's Checkout settings.
  for (const [name, value] of [
    ["name", "Test Buyer"],
    ["postalCode", "94103"],
  ] as const) {
    for (const f of page.frames()) {
      const loc = named(name)(f).first();
      if (await loc.isVisible().catch(() => false)) await loc.fill(value);
    }
  }
  // "Save my information" (Link) is pre-checked and then demands a phone number: opt out.
  for (const f of page.frames()) {
    const link = named("linkOptIn")(f).first();
    if (await link.isVisible().catch(() => false)) await link.uncheck({ force: true });
  }
  const pay = await inAnyFrame(page, "the Pay button", (f) =>
    f.getByRole("button", { name: "Pay", exact: true }),
  );
  await expect(pay).toBeEnabled();
  await pay.click();
}

test("Stripe test checkout -> success page -> webhook sets pass_expires_at -> panel shows Pass", async ({
  launch,
}, testInfo) => {
  test.setTimeout(150_000);
  const api = new ExternalApi();
  const why = await stripeSkipReason(api);
  skipOrFail(why !== null, `Stripe purchase e2e skipped: ${why}`);

  const email = `purchase-${Date.now()}@example.test`;
  const ext = await launch(api, { allowStripe: true });
  const panel = await ext.openPanel();
  await onboard(panel, email);

  // Settings -> "Get the Pass" (usage meter) -> screen 8 -> hero button opens Checkout in a tab.
  await panel.getByRole("button", { name: "Settings" }).click();
  await panel.getByRole("button", { name: "Get the Pass" }).click();
  await expect(panel.getByRole("heading", { name: "Job Hunt Pass" })).toBeVisible();
  expect(
    localD1Row<{ pass_expires_at: string | null }>(
      `SELECT pass_expires_at FROM users WHERE email = ${sqlString(email)}`,
    )?.pass_expires_at ?? null,
  ).toBeNull();

  const checkoutTab = ext.context.waitForEvent("page", { timeout: 30_000 });
  await panel.getByRole("button", { name: "Get the Pass" }).click();
  const checkout = await checkoutTab;
  await checkout.waitForURL(/^https:\/\/checkout\.stripe\.com\//, { timeout: 60_000 });

  await fillCheckout(checkout);

  // Stripe redirects to the API's own success page.
  await checkout.waitForURL(/\/v1\/billing\/success/, { timeout: 90_000 });
  await expect(checkout.getByRole("heading", { name: "You're all set" })).toBeVisible();
  await testInfo.attach("success-page", {
    body: await checkout.screenshot(),
    contentType: "image/png",
  });

  // The webhook, forwarded by `stripe listen`, sets pass_expires_at.
  const passExpiresAt = () =>
    localD1Row<{ pass_expires_at: string | null }>(
      `SELECT pass_expires_at FROM users WHERE email = ${sqlString(email)}`,
    )?.pass_expires_at ?? null;
  let expires: string | null = null;
  try {
    await expect
      .poll(passExpiresAt, { timeout: WEBHOOK_WAIT_MS, intervals: [2000] })
      .not.toBeNull();
    expires = passExpiresAt();
  } catch {
    /* no webhook in time: handled below */
  }
  skipOrFail(
    expires === null,
    `Paid, but no webhook arrived within ${WEBHOOK_WAIT_MS / 1000}s: is \`stripe listen --forward-to localhost:8787/v1/webhooks/stripe\` running?`,
  );
  expect(Date.parse(expires!)).toBeGreaterThan(Date.now() + 59 * 86_400_000);

  // The panel was polling /me: it now shows the Pass.
  await panel.bringToFront();
  await expect(panel.getByRole("heading", { name: /^You're in/ })).toBeVisible({
    timeout: 30_000,
  });
});
