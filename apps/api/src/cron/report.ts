import type { Env } from "../env";
import { now } from "../lib/clock";
import { dayKey } from "../lib/time";

const DAY_MS = 86_400_000;

/** Minimal health report. It becomes crawl health in I1. */
export interface ReportData {
  day: string;
  /** Postings first seen or re-seen that day. */
  jobsSeen: number;
  /** Total postings remembered. */
  jobsTotal: number;
  /** Careers-board checks recorded that day, by status. */
  careers: { status: string; n: number }[];
}

export async function collectReport(env: Env, at: Date = now()): Promise<ReportData> {
  const db = env.DB;
  const day = dayKey(new Date(at.getTime() - DAY_MS)); // the UTC day that just ended
  const like = `${day}%`;

  const seen = await db
    .prepare("SELECT COUNT(*) AS n FROM jobs WHERE last_seen_at LIKE ?")
    .bind(like)
    .first<{ n: number }>();
  const total = await db.prepare("SELECT COUNT(*) AS n FROM jobs").first<{ n: number }>();
  const careers = await db
    .prepare(
      "SELECT status, COUNT(*) AS n FROM careers_checks WHERE checked_at LIKE ? GROUP BY status ORDER BY n DESC, status",
    )
    .bind(like)
    .all<{ status: string; n: number }>();

  return {
    day,
    jobsSeen: seen?.n ?? 0,
    jobsTotal: total?.n ?? 0,
    careers: careers.results,
  };
}

export function formatReport(r: ReportData): string {
  const careers = r.careers.length ? r.careers.map((x) => `${x.status} ${x.n}`).join(", ") : "none";
  return [
    `**tl;da report for ${r.day}**`,
    `Postings seen: ${r.jobsSeen} (of ${r.jobsTotal} remembered)`,
    `Board checks: ${careers}`,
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
