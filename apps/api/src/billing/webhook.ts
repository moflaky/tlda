import { PASS } from "@tlda/shared";
import { now } from "../lib/clock";
import type { StripeEvent } from "./stripe";

export type WebhookOutcome =
  | "duplicate"
  | "purchase"
  | "refund"
  | "ignored_unpaid"
  | "ignored_no_user"
  | "ignored_unknown_payment"
  | "ignored_partial_refund"
  | "ignored_already_refunded"
  | "ignored_type";

const FMT = "%Y-%m-%dT%H:%M:%fZ";

/**
 * Records the event id first (a duplicate id means we already handled it), then applies it.
 * If applying throws, the id is removed again so Stripe's retry gets another go.
 */
export async function handleStripeEvent(
  db: D1Database,
  event: StripeEvent,
): Promise<WebhookOutcome> {
  const at = now().toISOString();
  const ins = await db
    .prepare("INSERT OR IGNORE INTO stripe_events (id, type, processed_at) VALUES (?, ?, ?)")
    .bind(event.id, event.type, at)
    .run();
  if ((ins.meta?.changes ?? 0) === 0) return "duplicate";
  try {
    return await apply(db, event, at);
  } catch (e) {
    await db.prepare("DELETE FROM stripe_events WHERE id = ?").bind(event.id).run();
    throw e;
  }
}

async function apply(db: D1Database, event: StripeEvent, at: string): Promise<WebhookOutcome> {
  if (event.type === "checkout.session.completed") {
    const s = event.data.object;
    if (s.payment_status !== "paid") return "ignored_unpaid";
    const userId = s.client_reference_id;
    const user = userId
      ? await db.prepare("SELECT id FROM users WHERE id = ?").bind(userId).first<{ id: string }>()
      : null;
    if (!user) {
      console.warn("stripe checkout without a known user", event.id); // ids only, no email
      return "ignored_no_user";
    }
    const pi =
      typeof s.payment_intent === "string" ? s.payment_intent : (s.payment_intent?.id ?? null);
    await db.batch([
      db
        .prepare(
          `INSERT INTO payments (checkout_session_id, user_id, payment_intent_id, amount_cents, pass_days, status, created_at)
           VALUES (?, ?, ?, ?, ?, 'paid', ?)`,
        )
        .bind(s.id, user.id, pi, s.amount_total ?? PASS.priceCents, PASS.days, at),
      db
        .prepare(
          `UPDATE users SET pass_expires_at =
             strftime('${FMT}', max(?, COALESCE(pass_expires_at, ?)), '+' || ? || ' days')
           WHERE id = ?`,
        )
        .bind(at, at, PASS.days, user.id),
    ]);
    return "purchase";
  }

  if (event.type === "charge.refunded") {
    const ch = event.data.object;
    if (!ch.refunded) return "ignored_partial_refund"; // only a full refund takes the days back
    const pi =
      typeof ch.payment_intent === "string" ? ch.payment_intent : (ch.payment_intent?.id ?? null);
    const pay = pi
      ? await db
          .prepare(
            "SELECT checkout_session_id, user_id, pass_days, status FROM payments WHERE payment_intent_id = ?",
          )
          .bind(pi)
          .first<{
            checkout_session_id: string;
            user_id: string;
            pass_days: number;
            status: string;
          }>()
      : null;
    if (!pay) return "ignored_unknown_payment";
    if (pay.status === "refunded") return "ignored_already_refunded";
    // Users first, guarded on the payment still being 'paid', then flip the payment: in one
    // batch (a transaction), so two concurrent refund events can't both subtract the days.
    const [, flipped] = await db.batch([
      db
        .prepare(
          `UPDATE users SET pass_expires_at = CASE
             WHEN pass_expires_at > ? THEN max(?, strftime('${FMT}', pass_expires_at, '-' || ? || ' days'))
             ELSE pass_expires_at END
           WHERE id = ?
             AND EXISTS (SELECT 1 FROM payments WHERE checkout_session_id = ? AND status = 'paid')`,
        )
        .bind(at, at, pay.pass_days, pay.user_id, pay.checkout_session_id),
      db
        .prepare(
          "UPDATE payments SET status = 'refunded' WHERE checkout_session_id = ? AND status = 'paid'",
        )
        .bind(pay.checkout_session_id),
    ]);
    if (!flipped?.meta.changes) return "ignored_already_refunded";
    return "refund";
  }
  return "ignored_type";
}
