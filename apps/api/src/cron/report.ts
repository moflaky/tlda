import type { Env } from "../env";
import { now } from "../lib/clock";
import { dayKey } from "../lib/time";
import { tagReport } from "../crawl/tag";

const DAY_MS = 86_400_000;

/** Crawl health for the UTC day that just ended. */
export interface ReportData {
  day: string;
  runs: number;
  dispatched: number;
  ok: number;
  failed: number;
  opened: number;
  closed: number;
  /** Active (not retired) companies and the postings currently open. */
  companies: number;
  openPostings: number;
  /** Companies by last_status, e.g. too_large 3. */
  statuses: { status: string; n: number }[];
  /** Days the rollup could not catch up after an outage (`meta.rollup_skipped`), or null. */
  rollupSkipped: string | null;
  /** Stack-fit tagging: postings tagged and failed that day, pending now, and skipped on boards too large for the Worker. */
  tags: { tagged: number; failed: number; pending: number; skippedLarge: number };
}

export async function collectReport(env: Env, at: Date = now()): Promise<ReportData> {
  const db = env.DB;
  const day = dayKey(new Date(at.getTime() - DAY_MS)); // the UTC day that just ended
  const like = `${day}%`;

  const runs = await db
    .prepare(
      `SELECT COUNT(*) AS runs, COALESCE(SUM(companies_dispatched), 0) AS dispatched,
        COALESCE(SUM(companies_ok), 0) AS ok, COALESCE(SUM(companies_failed), 0) AS failed,
        COALESCE(SUM(postings_opened), 0) AS opened, COALESCE(SUM(postings_closed), 0) AS closed
       FROM crawl_runs WHERE started_at LIKE ?`,
    )
    .bind(like)
    .first<Omit<ReportData, "day" | "companies" | "openPostings" | "statuses" | "tags">>();
  const totals = await db
    .prepare(
      "SELECT COUNT(*) AS companies, COALESCE(SUM(open_count), 0) AS openPostings FROM companies WHERE retired_at IS NULL",
    )
    .first<{ companies: number; openPostings: number }>();
  const statuses = await db
    .prepare(
      `SELECT last_status AS status, COUNT(*) AS n FROM companies
       WHERE last_status IS NOT NULL AND retired_at IS NULL GROUP BY last_status ORDER BY n DESC, status`,
    )
    .all<{ status: string; n: number }>();

  return {
    day,
    runs: runs?.runs ?? 0,
    dispatched: runs?.dispatched ?? 0,
    ok: runs?.ok ?? 0,
    failed: runs?.failed ?? 0,
    opened: runs?.opened ?? 0,
    closed: runs?.closed ?? 0,
    companies: totals?.companies ?? 0,
    openPostings: totals?.openPostings ?? 0,
    statuses: statuses.results,
    tags: await tagReport(db, day),
    rollupSkipped:
      (
        await db
          .prepare("SELECT value FROM meta WHERE key = 'rollup_skipped'")
          .first<{ value: string }>()
      )?.value ?? null,
  };
}

export function formatReport(r: ReportData): string {
  const statuses = r.statuses.length
    ? r.statuses.map((x) => `${x.status} ${x.n}`).join(", ")
    : "none";
  return [
    `**tl;da report for ${r.day}**`,
    `Crawl: ${r.runs} runs, ${r.dispatched} boards dispatched, ${r.ok} ok, ${r.failed} failed`,
    `Postings: ${r.opened} opened, ${r.closed} closed (${r.openPostings} open across ${r.companies} companies)`,
    `Board status: ${statuses}`,
    `Tagging: ${r.tags.tagged} tagged, ${r.tags.pending} pending, ${r.tags.failed} failed, ${r.tags.skippedLarge} skipped_large`,
    ...(r.rollupSkipped ? [`Rollup skipped days: ${r.rollupSkipped}`] : []),
  ].join("\n");
}

/** Build the report and POST it to REPORT_WEBHOOK_URL. Never throws. */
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
