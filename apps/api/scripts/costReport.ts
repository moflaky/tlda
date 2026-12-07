/**
 * Pure aggregation + formatting for `pnpm --filter api cost:report` (P1-19). No I/O here: the
 * caller supplies the result sets, so tests run the queries against node:sqlite and the CLI
 * against local D1. Money stays integer micro-dollars until formatUsd().
 */
export type Row = Record<string, unknown>;
export type Query = (sql: string) => Row[];

export const CAREERS_STATUSES = [
  "found_open",
  "not_found",
  "closed",
  "no_board",
  "pending",
] as const;
export const TOAST_VIAS = ["apply_click_toast", "copy_toast"] as const;

export interface CostReport {
  day: string;
  freeMicros: number;
  paidMicros: number;
  calls: number;
  cacheHits: number;
  decodes: number;
  careers: Record<string, number>;
  toastsAccepted: number;
  topUsers: { idPrefix: string; plan: "free" | "pass"; micros: number; decodes: number }[];
}

export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const int = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0));

/** The statements the report needs, in order. `day` is validated, so interpolating it is safe. */
export function reportQueries(day: string): string[] {
  if (!DAY_RE.test(day)) throw new Error(`Invalid day "${day}", expected YYYY-MM-DD`);
  const vias = TOAST_VIAS.map((v) => `'${v}'`).join(",");
  return [
    `SELECT free_micros, paid_micros, calls, cache_hits FROM spend WHERE day = '${day}'`,
    `SELECT COUNT(*) AS n FROM decodes WHERE substr(created_at, 1, 10) = '${day}'`,
    `SELECT status, COUNT(*) AS n FROM careers_checks WHERE substr(checked_at, 1, 10) = '${day}' GROUP BY status`,
    `SELECT COUNT(*) AS n FROM status_events WHERE via IN (${vias}) AND substr(at, 1, 10) = '${day}'`,
    `SELECT substr(u.id, 1, 8) AS id_prefix,
            CASE WHEN u.pass_expires_at IS NOT NULL AND u.pass_expires_at > '${day}T00:00:00.000Z' THEN 'pass' ELSE 'free' END AS plan,
            SUM(g.cost_micros) AS micros, SUM(g.count) AS decodes
       FROM usage g JOIN users u ON u.id = g.user_id
      WHERE g.period = '${day}' AND g.cost_micros > 0
      GROUP BY u.id ORDER BY micros DESC LIMIT 5`,
  ];
}

/** Run the report queries one by one through `query`. */
export function buildReport(day: string, query: Query): CostReport {
  return assemble(
    day,
    reportQueries(day).map((q) => query(q)),
  );
}

/** Build the report from the result sets of reportQueries(day), in the same order. */
export function assemble(day: string, results: Row[][]): CostReport {
  const [spend, decodes, careers, toasts, top] = results;
  const s = spend?.[0] ?? {};
  const mix: Record<string, number> = Object.fromEntries(CAREERS_STATUSES.map((k) => [k, 0]));
  for (const r of careers ?? []) mix[String(r.status)] = int(r.n);
  return {
    day,
    freeMicros: int(s.free_micros),
    paidMicros: int(s.paid_micros),
    calls: int(s.calls),
    cacheHits: int(s.cache_hits),
    decodes: int(decodes?.[0]?.n),
    careers: mix,
    toastsAccepted: int(toasts?.[0]?.n),
    topUsers: (top ?? []).map((r) => ({
      idPrefix: String(r.id_prefix),
      plan: r.plan === "pass" ? "pass" : "free",
      micros: int(r.micros),
      decodes: int(r.decodes),
    })),
  };
}

/** Integer micro-dollars to "$0.001234" (always 6 decimals; no floating point). */
export function formatUsd(micros: number): string {
  const sign = micros < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(micros));
  const whole = Math.trunc(abs / 1_000_000);
  const frac = String(abs % 1_000_000).padStart(6, "0");
  return `${sign}$${whole}.${frac}`;
}

const money = (micros: number) => `${formatUsd(micros)} (${micros} micros)`;

/** Cache hits over all lookups (model calls + full cache hits), one decimal, integer math. */
export function formatRate(hits: number, calls: number): string {
  const total = hits + calls;
  if (total === 0) return "n/a (no lookups)";
  const tenths = Math.round((hits * 1000) / total);
  return `${Math.floor(tenths / 10)}.${tenths % 10}%`;
}

export function formatReport(r: CostReport): string {
  const total = r.freeMicros + r.paidMicros;
  const avg = r.decodes > 0 ? money(Math.round(total / r.decodes)) : "n/a (no decodes)";
  const known = CAREERS_STATUSES as readonly string[];
  const mix = [
    ...CAREERS_STATUSES.map((k) => `${k} ${r.careers[k] ?? 0}`),
    ...Object.keys(r.careers)
      .filter((k) => !known.includes(k))
      .map((k) => `${k} ${r.careers[k]}`),
  ].join(" | ");
  const lines = [
    `tl;da cost report, ${r.day} (UTC, local D1)`,
    "",
    `Spend, free        ${money(r.freeMicros)}`,
    `Spend, paid        ${money(r.paidMicros)}`,
    `Spend, total       ${money(total)}`,
    `Model calls        ${r.calls}`,
    `Cache hits         ${r.cacheHits}`,
    `Cache hit rate     ${formatRate(r.cacheHits, r.calls)}`,
    `Decodes            ${r.decodes}`,
    `Avg cost / decode  ${avg}`,
    "",
    `Careers checks     ${mix}`,
    `Toasts shown       n/a (not recorded in Phase 1)`,
    `Toasts accepted    ${r.toastsAccepted}`,
    "",
    "Top users by spend (id prefix, plan)",
  ];
  if (r.topUsers.length === 0) lines.push("  (none)");
  for (const u of r.topUsers) {
    lines.push(`  ${u.idPrefix}  ${u.plan.padEnd(4)}  ${money(u.micros)}  ${u.decodes} decodes`);
  }
  return lines.join("\n");
}
