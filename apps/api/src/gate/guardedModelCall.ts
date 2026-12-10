/**
 * THE GATE. Every model call in the product goes through guardedModelCall(); the raw client
 * (src/model/client.ts) is only importable from this directory (enforced by ESLint
 * no-restricted-imports in eslint.config.js). Routes receive `call`, never `callModel`.
 *
 * Order, cheapest first, and NO model call before step 5:
 *   1 flagged -> 2 rate limit (minute, hour) -> 3 quota (read only) -> 4 spend breaker
 *   -> 5 callback -> 6 record in one D1 batch().
 *
 * Money is integer micro-dollars. Never logs or stores prompt/resume text.
 */
import { LIMITS, PLANS, type Plan } from "@tlda/shared";
import type { Env, UserRow } from "../env";
import { HttpError } from "../lib/errors";
import { now } from "../lib/clock";
import { planOf } from "../lib/plan";
import { dayKey, nextUtcMidnight } from "../lib/time";
import { callModel, type ModelRequest, type ModelResult } from "../model/client";
export { ModelCallError } from "../model/client";

export type { ModelRequest, ModelResult };

/** SPEC §12 defaults, used when the env var is unset or not an integer. */
export const DEFAULT_FREE_DAILY_BUDGET_MICROS = 2_000_000;
export const DEFAULT_PAID_DAILY_BUDGET_MICROS = 15_000_000;

export type GateKind = "decode" | "tailor";

export interface GateContext {
  env: Env;
  /** Injectable for tests; defaults to global fetch inside the client. */
  fetch?: typeof fetch;
}

/** The only handle a route gets to the model. */
export interface GatedCall {
  /** One model call (the client may internally retry once). Usage and cost are accumulated. */
  model<T>(req: ModelRequest<T>): Promise<ModelResult<T>>;
  /** Mark that a result was served from cache instead of a model call. */
  cacheHit(): void;
}

export interface GateOptions<R> {
  user: UserRow;
  kind: GateKind;
  run: (call: GatedCall) => Promise<{ result: R; chargeQuota: boolean }>;
}

function parseBudget(raw: string | undefined, fallback: number): number {
  if (raw === undefined || !/^\d+$/.test(raw.trim())) return fallback;
  return Number.parseInt(raw.trim(), 10);
}

function minuteBucket(d: Date): string {
  return `m:${d.toISOString().slice(0, 16)}`;
}
function hourBucket(d: Date): string {
  return `h:${d.toISOString().slice(0, 13)}`;
}
function nextMinute(d: Date): string {
  return new Date(Math.floor(d.getTime() / 60_000) * 60_000 + 60_000).toISOString();
}
function nextHour(d: Date): string {
  return new Date(Math.floor(d.getTime() / 3_600_000) * 3_600_000 + 3_600_000).toISOString();
}

/** Atomic increment-and-read: a single upsert with RETURNING, so concurrent requests never lose a count. */
async function bump(db: D1Database, userId: string, bucket: string): Promise<number> {
  const row = await db
    .prepare(
      `INSERT INTO rate_buckets (user_id, bucket, count) VALUES (?, ?, 1)
       ON CONFLICT(user_id, bucket) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(userId, bucket)
    .first<{ count: number }>();
  return row?.count ?? 1;
}

async function checkRateLimit(db: D1Database, userId: string, at: Date): Promise<void> {
  const perMinute = await bump(db, userId, minuteBucket(at));
  if (perMinute > LIMITS.ratePerMinute)
    throw new HttpError(
      "rate_limited",
      "Too many requests. Try again in a minute.",
      429,
      nextMinute(at),
    );
  const perHour = await bump(db, userId, hourBucket(at));
  if (perHour > LIMITS.ratePerHour)
    throw new HttpError(
      "rate_limited",
      "Too many requests this hour. Try again later.",
      429,
      nextHour(at),
    );
}

async function checkQuota(db: D1Database, user: UserRow, plan: Plan, kind: GateKind, at: Date) {
  const limit = kind === "decode" ? PLANS[plan].decodesPerDay : PLANS[plan].tailorsPerDay;
  const row = await db
    .prepare("SELECT count FROM usage WHERE user_id = ? AND kind = ? AND period = ?")
    .bind(user.id, kind, dayKey(at))
    .first<{ count: number }>();
  if ((row?.count ?? 0) >= limit) {
    const msg =
      limit === 0
        ? "This feature needs a Job Hunt Pass."
        : `You've used today's ${limit} ${kind === "decode" ? "decodes" : "tailors"}.`;
    throw new HttpError("quota_exceeded", msg, 402, nextUtcMidnight(at));
  }
}

async function checkSpend(env: Env, plan: Plan, at: Date): Promise<void> {
  const row = await env.DB.prepare("SELECT free_micros, paid_micros FROM spend WHERE day = ?")
    .bind(dayKey(at))
    .first<{ free_micros: number; paid_micros: number }>();
  const free = row?.free_micros ?? 0;
  const paid = row?.paid_micros ?? 0;
  if (
    PLANS[plan].affectedByFreeBreaker &&
    free >= parseBudget(env.FREE_DAILY_BUDGET_MICROS, DEFAULT_FREE_DAILY_BUDGET_MICROS)
  )
    throw new HttpError(
      "free_paused",
      "Free decodes are paused for today. They resume at midnight UTC.",
      503,
      nextUtcMidnight(at),
    );
  if (free + paid >= parseBudget(env.PAID_DAILY_BUDGET_MICROS, DEFAULT_PAID_DAILY_BUDGET_MICROS))
    throw new HttpError("service_paused", "The analysis service is temporarily unavailable.", 503);
}

interface Tally {
  micros: number;
  calls: number;
  cacheHits: number;
}

async function record(
  db: D1Database,
  user: UserRow,
  plan: Plan,
  kind: GateKind,
  at: Date,
  tally: Tally,
  chargeQuota: boolean,
): Promise<void> {
  const day = dayKey(at);
  const col = plan === "free" ? "free_micros" : "paid_micros";
  const spend = db
    .prepare(
      `INSERT INTO spend (day, ${col}, calls, cache_hits) VALUES (?, ?, ?, ?)
       ON CONFLICT(day) DO UPDATE SET ${col} = ${col} + excluded.${col},
         calls = calls + excluded.calls, cache_hits = cache_hits + excluded.cache_hits`,
    )
    .bind(day, tally.micros, tally.calls, tally.cacheHits);
  const usage = db
    .prepare(
      `INSERT INTO usage (user_id, kind, period, count, cost_micros) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, kind, period) DO UPDATE SET count = count + excluded.count,
         cost_micros = cost_micros + excluded.cost_micros`,
    )
    .bind(user.id, kind, day, chargeQuota ? 1 : 0, tally.micros);
  await db.batch([spend, usage]);
}

function billed(e: unknown): { micros: number } | null {
  const m = (e as { costMicros?: unknown } | null)?.costMicros;
  return typeof m === "number" && Number.isInteger(m) ? { micros: m } : null;
}

export async function guardedModelCall<R>(ctx: GateContext, opts: GateOptions<R>): Promise<R> {
  const { env } = ctx;
  const { user, kind } = opts;
  const at = now();
  const plan = planOf(user, at);

  // 1. identity
  if (user.flagged)
    throw new HttpError("account_flagged", "This account has been restricted.", 403);
  // 2. rate limit (minute + hour)
  await checkRateLimit(env.DB, user.id, at);
  // 3. quota (read only; charged after success)
  await checkQuota(env.DB, user, plan, kind, at);
  // 4. spend breaker
  await checkSpend(env, plan, at);

  // 5. callback, with the only handle to the model
  const tally: Tally = { micros: 0, calls: 0, cacheHits: 0 };
  const call: GatedCall = {
    async model<T>(req: ModelRequest<T>) {
      try {
        const res = await callModel(req, { env, fetch: ctx.fetch });
        tally.micros += res.costMicros;
        tally.calls += 1;
        return res;
      } catch (e) {
        // Tokens may have been billed before the failure (ModelCallError / HttpError with cost).
        const b = billed(e);
        if (b) {
          tally.micros += b.micros;
          tally.calls += 1;
        }
        throw e;
      }
    },
    cacheHit() {
      tally.cacheHits += 1;
    },
  };

  let out: { result: R; chargeQuota: boolean };
  try {
    out = await opts.run(call);
  } catch (e) {
    // Record billed spend, never charge quota, then surface the original error.
    if (tally.micros > 0 || tally.calls > 0 || tally.cacheHits > 0) {
      await record(env.DB, user, plan, kind, at, tally, false).catch((re) =>
        logLostSpend(re, kind, tally),
      );
    }
    throw e;
  }

  // 6. record in one atomic batch. The model was already billed, so a failed write must not
  // throw away the result: log the lost spend for reconciliation and still serve the user.
  await record(env.DB, user, plan, kind, at, tally, out.chargeQuota).catch((re) =>
    logLostSpend(re, kind, tally),
  );
  return out.result;
}

/** Spend that billed but couldn't be written. Counts only: never prompt, resume or user text. */
function logLostSpend(err: unknown, kind: GateKind, tally: Tally): void {
  console.error(
    JSON.stringify({
      event: "spend_record_failed",
      kind,
      micros: tally.micros,
      calls: tally.calls,
      cacheHits: tally.cacheHits,
      error: err instanceof Error ? err.name : "unknown",
    }),
  );
}
