import { PLANS } from "@tlda/shared";
import type { Env } from "../env";
import { now } from "../lib/clock";
import { planOf } from "../lib/plan";
import { dayKey } from "../lib/time";

const DAY_MS = 86_400_000;
export const ANOMALY_MULTIPLIER = 3;

export interface ReportData {
  day: string;
  freeMicros: number;
  paidMicros: number;
  calls: number;
  cacheHits: number;
  cacheHitPct: number;
  decodes: number;
  avgDecodeMicros: number;
  careers: { status: string; n: number }[];
  applications: { via: string; n: number }[];
  followups: { answers: number; outcomes: number; pct: number };
  newUsers: number;
  passesSold: number;
  passesRefunded: number;
  topUsers: { email: string; micros: number }[];
  flagged: { email: string; attempts: number; limit: number }[];
}

/** "matthew@gmail.com" -> "m***@gmail.com". Never put a raw email in a report or a log. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  return `${email[0]}***${email.slice(at)}`;
}

/** Integer micro-dollars to "$1.23" for message text only. */
export function formatMicros(micros: number): string {
  const cents = Math.round(micros / 10_000);
  return `$${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

const pct = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 100) : 0);

/**
 * Flag users whose decode attempts yesterday exceeded 3 x their plan's daily limit.
 * Attempts = the per-hour rate-limit buckets (bumped before the quota check, so blocked tries
 * count; `usage.count` only counts successes). The buckets do not distinguish decode from
 * tailor, so tailor attempts count as well.
 */
async function flagAnomalies(env: Env, day: string, at: Date): Promise<ReportData["flagged"]> {
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.email, u.pass_expires_at, SUM(b.count) AS attempts
       FROM rate_buckets b JOIN users u ON u.id = b.user_id
      WHERE b.bucket LIKE ? AND u.flagged = 0
      GROUP BY u.id`,
  )
    .bind(`h:${day}%`)
    .all<{ id: string; email: string; pass_expires_at: string | null; attempts: number }>();
  const flagged: ReportData["flagged"] = [];
  for (const u of results) {
    const limit = PLANS[planOf(u, at)].decodesPerDay;
    if (u.attempts > ANOMALY_MULTIPLIER * limit) {
      await env.DB.prepare("UPDATE users SET flagged = 1 WHERE id = ?").bind(u.id).run();
      flagged.push({ email: maskEmail(u.email), attempts: u.attempts, limit });
    }
  }
  return flagged;
}

export async function collectReport(env: Env, at: Date = now()): Promise<ReportData> {
  const db = env.DB;
  const day = dayKey(new Date(at.getTime() - DAY_MS)); // the UTC day that just ended
  const like = `${day}%`;

  const spend = await db
    .prepare("SELECT free_micros, paid_micros, calls, cache_hits FROM spend WHERE day = ?")
    .bind(day)
    .first<{ free_micros: number; paid_micros: number; calls: number; cache_hits: number }>();
  const dec = await db
    .prepare(
      `SELECT COALESCE(SUM(count), 0) AS n, COALESCE(SUM(cost_micros), 0) AS micros
         FROM usage WHERE kind = 'decode' AND period = ?`,
    )
    .bind(day)
    .first<{ n: number; micros: number }>();
  const careers = await db
    .prepare(
      "SELECT status, COUNT(*) AS n FROM careers_checks WHERE checked_at LIKE ? GROUP BY status ORDER BY n DESC, status",
    )
    .bind(like)
    .all<{ status: string; n: number }>();
  const applications = await db
    .prepare(
      "SELECT via, COUNT(*) AS n FROM status_events WHERE status = 'applied' AND at LIKE ? GROUP BY via ORDER BY n DESC, via",
    )
    .bind(like)
    .all<{ via: string; n: number }>();
  const fu = await db
    .prepare(
      `SELECT COUNT(*) AS answers, COALESCE(SUM(status != 'applied'), 0) AS outcomes
         FROM status_events WHERE via = 'followup_card' AND at LIKE ?`,
    )
    .bind(like)
    .first<{ answers: number; outcomes: number }>();
  const newUsers = await db
    .prepare("SELECT COUNT(*) AS n FROM users WHERE created_at LIKE ?")
    .bind(like)
    .first<{ n: number }>();
  const pay = await db
    .prepare(
      `SELECT COUNT(*) AS sold, COALESCE(SUM(status = 'refunded'), 0) AS refunded
         FROM payments WHERE created_at LIKE ?`,
    )
    .bind(like)
    .first<{ sold: number; refunded: number }>();
  const top = await db
    .prepare(
      `SELECT u.email, SUM(g.cost_micros) AS micros
         FROM usage g JOIN users u ON u.id = g.user_id
        WHERE g.period = ? GROUP BY u.id HAVING micros > 0
        ORDER BY micros DESC, u.id LIMIT 5`,
    )
    .bind(day)
    .all<{ email: string; micros: number }>();

  const calls = spend?.calls ?? 0;
  const cacheHits = spend?.cache_hits ?? 0;
  const decodes = dec?.n ?? 0;
  const answers = fu?.answers ?? 0;
  const outcomes = fu?.outcomes ?? 0;

  return {
    day,
    freeMicros: spend?.free_micros ?? 0,
    paidMicros: spend?.paid_micros ?? 0,
    calls,
    cacheHits,
    cacheHitPct: pct(cacheHits, calls + cacheHits),
    decodes,
    avgDecodeMicros: decodes > 0 ? Math.floor((dec?.micros ?? 0) / decodes) : 0,
    careers: careers.results,
    applications: applications.results,
    followups: { answers, outcomes, pct: pct(outcomes, answers) },
    newUsers: newUsers?.n ?? 0,
    passesSold: pay?.sold ?? 0,
    passesRefunded: pay?.refunded ?? 0,
    topUsers: top.results.map((r) => ({ email: maskEmail(r.email), micros: r.micros })),
    flagged: await flagAnomalies(env, day, at),
  };
}

function mix<T extends { n: number }>(rows: T[], label: (r: T) => string): string {
  return rows.length ? rows.map((r) => `${label(r)} ${r.n}`).join(", ") : "none";
}

export function formatReport(r: ReportData): string {
  const top = r.topUsers.length
    ? r.topUsers.map((u) => `${u.email} ${formatMicros(u.micros)}`).join(", ")
    : "none";
  const flagged = r.flagged.length
    ? r.flagged.map((u) => `${u.email} (${u.attempts} attempts, limit ${u.limit}/day)`).join(", ")
    : "none";
  return [
    `**tl;da report for ${r.day}**`,
    `Spend: free ${formatMicros(r.freeMicros)}, paid ${formatMicros(r.paidMicros)}`,
    `Model calls: ${r.calls}, cache hit ${r.cacheHitPct}%`,
    `Decodes: ${r.decodes}, avg cost ${formatMicros(r.avgDecodeMicros)}`,
    `Careers checks: ${mix(r.careers, (x) => x.status)}`,
    `Applications captured: ${mix(r.applications, (x) => x.via)}`,
    `Follow-ups: ${r.followups.answers} answered, ${r.followups.pct}% reported an outcome`,
    `New users: ${r.newUsers}`,
    `Passes: ${r.passesSold} sold, ${r.passesRefunded} refunded`,
    `Top users by cost: ${top}`,
    `Newly flagged: ${flagged}`,
  ].join("\n");
}

/** Build the report, flag anomalies, POST to REPORT_WEBHOOK_URL. Never throws. */
export async function report(
  env: Env,
  opts: { at?: Date; fetch?: typeof fetch } = {},
): Promise<{ sent: boolean; payload?: { username: string; content: string } }> {
  try {
    const url = env.REPORT_WEBHOOK_URL?.trim();
    if (!url) {
      console.log("report skipped: REPORT_WEBHOOK_URL is not set");
      return { sent: false };
    }
    const data = await collectReport(env, opts.at ?? now());
    const payload = { username: "tl;da", content: formatReport(data) };
    const res = await (opts.fetch ?? fetch)(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) console.error("report webhook failed", res.status);
    return { sent: res.ok, payload };
  } catch (e) {
    console.error("report failed", (e as Error)?.name); // never the URL or message
    return { sent: false };
  }
}
