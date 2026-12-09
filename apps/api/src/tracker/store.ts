/** D1 access for the tracker: summaries, list, detail, status writes, follow-ups, delete. */
import {
  ApplicationStatusSchema,
  GhostRiskSchema,
  LIMITS,
  JobAnalysisSchema,
  ResumeMatchSchema,
  computeGhostRisk,
  type ApplicationStatus,
  type CareersCheck,
  type DecodeResult,
  type DecodeSummary,
  type FollowUp,
  type GhostRisk,
  type JobSource,
  type Plan,
  type SetStatusRequest,
} from "@tlda/shared";
import type { Env, UserRow } from "../env";
import { getCheck, toCareersCheck } from "../careers/store";
import { countReposts } from "../jobs";
import { getCompanyStats } from "../stats/companyStats";
import { planStatusChange } from "./status";

const DAY = 86_400_000;
const GHOST_MAX_AGE_MS = DAY;

interface SummaryRow {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  score: number | null;
  ghost_level: DecodeSummary["ghostLevel"];
  has_high_flag: number;
  status: ApplicationStatus;
  status_updated_at: string;
  created_at: string;
}
/** Location is not a column; it lives in the stored analysis copy (analysis_json.job.location). */
const SUMMARY_COLS =
  "id, title, company, json_extract(analysis_json, '$.job.location') AS location, score, ghost_level, has_high_flag, status, status_updated_at, created_at";

const toSummary = (r: SummaryRow): DecodeSummary => ({
  id: r.id,
  title: r.title,
  company: r.company,
  location: typeof r.location === "string" && r.location ? r.location : null,
  score: r.score,
  ghostLevel: r.ghost_level,
  hasHighFlag: r.has_high_flag === 1,
  status: r.status,
  statusUpdatedAt: r.status_updated_at,
  createdAt: r.created_at,
});

/* ───────── list ───────── */

export interface ListQuery {
  status?: ApplicationStatus;
  ghost?: DecodeSummary["ghostLevel"];
  minScore?: number;
  q?: string;
  cursor?: string;
  limit: number;
}

const encodeCursor = (at: string, id: string) => btoa(JSON.stringify([at, id]));
export function decodeCursor(c: string): [string, string] | null {
  try {
    const v: unknown = JSON.parse(atob(c));
    return Array.isArray(v) && typeof v[0] === "string" && typeof v[1] === "string"
      ? [v[0], v[1]]
      : null;
  } catch {
    return null;
  }
}

/** Newest status change first; ties broken by id so pages never skip or repeat a row. */
export async function listDecodes(
  db: D1Database,
  userId: string,
  q: ListQuery,
  cursor: [string, string] | null,
): Promise<{ items: DecodeSummary[]; nextCursor: string | null }> {
  const where = ["user_id = ?"];
  const params: unknown[] = [userId];
  const add = (clause: string, ...p: unknown[]) => {
    where.push(clause);
    params.push(...p);
  };
  if (q.status) add("status = ?", q.status);
  if (q.ghost) add("ghost_level = ?", q.ghost);
  if (q.minScore !== undefined) add("score >= ?", q.minScore);
  if (q.q) {
    const like = `%${q.q.toLowerCase().replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    where.push(
      "(lower(title) LIKE ? ESCAPE '\\' OR lower(COALESCE(company, '')) LIKE ? ESCAPE '\\')",
    );
    params.push(like, like);
  }
  if (cursor) {
    where.push("(status_updated_at < ? OR (status_updated_at = ? AND id < ?))");
    params.push(cursor[0], cursor[0], cursor[1]);
  }
  const { results } = await db
    .prepare(
      `SELECT ${SUMMARY_COLS} FROM decodes WHERE ${where.join(" AND ")}
        ORDER BY status_updated_at DESC, id DESC LIMIT ?`,
    )
    .bind(...params, q.limit + 1)
    .all<SummaryRow>();
  const page = results.slice(0, q.limit);
  const last = page[page.length - 1];
  return {
    items: page.map(toSummary),
    nextCursor:
      results.length > q.limit && last ? encodeCursor(last.status_updated_at, last.id) : null,
  };
}

/* ───────── status ───────── */

export async function getSummary(
  db: D1Database,
  userId: string,
  id: string,
): Promise<DecodeSummary | null> {
  const r = await db
    .prepare(`SELECT ${SUMMARY_COLS} FROM decodes WHERE id = ? AND user_id = ?`)
    .bind(id, userId)
    .first<SummaryRow>();
  return r ? toSummary(r) : null;
}

/** Applies a SetStatusRequest to the user's decode. Returns null when it isn't theirs. */
export async function setStatus(
  db: D1Database,
  user: UserRow,
  id: string,
  req: SetStatusRequest,
  at: Date,
): Promise<DecodeSummary | null> {
  const prev = await db
    .prepare(
      "SELECT status, applied_at, followup_mark, shared FROM decodes WHERE id = ? AND user_id = ?",
    )
    .bind(id, user.id)
    .first<{
      status: string;
      applied_at: string | null;
      followup_mark: number | null;
      shared: number;
    }>();
  if (!prev) return null;
  const plan = planStatusChange(
    { ...prev, status: ApplicationStatusSchema.parse(prev.status) },
    req,
    user.share_outcomes === 1,
    at,
  );
  const iso = at.toISOString();
  const sched = plan.schedule === "keep" ? null : plan.schedule;
  const keep = sched === null;
  const stmts = [
    db
      .prepare(
        `UPDATE decodes SET status = ?,
           status_updated_at = CASE WHEN ? THEN ? ELSE status_updated_at END,
           applied_at = ?, shared = ?,
           next_followup_at = CASE WHEN ? THEN next_followup_at ELSE ? END,
           followup_mark = CASE WHEN ? THEN followup_mark ELSE ? END,
           expires_at = CASE WHEN ? THEN NULL ELSE expires_at END
         WHERE id = ? AND user_id = ?`,
      )
      .bind(
        plan.status,
        plan.statusChanged ? 1 : 0,
        iso,
        plan.appliedAt,
        plan.shared,
        keep ? 1 : 0,
        sched?.next ?? null,
        keep ? 1 : 0,
        sched?.mark ?? null,
        plan.clearExpiry ? 1 : 0,
        id,
        user.id,
      ),
  ];
  if (plan.logEvent) {
    stmts.push(
      db
        .prepare("INSERT INTO status_events (decode_id, status, via, at) VALUES (?, ?, ?, ?)")
        .bind(id, plan.status, req.via, iso),
    );
  }
  await db.batch(stmts);
  return getSummary(db, user.id, id);
}

/* ───────── follow-ups ───────── */

export async function dueFollowUps(db: D1Database, userId: string, at: Date): Promise<FollowUp[]> {
  const { results } = await db
    .prepare(
      `SELECT id, title, company, applied_at, followup_mark FROM decodes
        WHERE user_id = ? AND status = 'applied' AND next_followup_at IS NOT NULL AND next_followup_at <= ?
        ORDER BY next_followup_at ASC, id ASC`,
    )
    .bind(userId, at.toISOString())
    .all<{
      id: string;
      title: string;
      company: string | null;
      applied_at: string | null;
      followup_mark: number | null;
    }>();
  return results.map((r) => ({
    decodeId: r.id,
    title: r.title,
    company: r.company,
    appliedAt: r.applied_at ?? "",
    dayMark: r.followup_mark === 21 ? 21 : 7,
  }));
}

/* ───────── delete ───────── */

export async function deleteDecode(db: D1Database, userId: string, id: string): Promise<boolean> {
  const r = await db
    .prepare("DELETE FROM decodes WHERE id = ? AND user_id = ?")
    .bind(id, userId)
    .run();
  return (r.meta.changes ?? 0) > 0;
}

/* ───────── detail ───────── */

interface DetailRow extends SummaryRow {
  job_hash: string;
  company_key: string;
  job_url: string;
  source: JobSource;
  analysis_json: string;
  ghost_json: string;
  match_json: string | null;
  model_analysis: string;
  model_match: string | null;
  cost_micros: number;
}

/**
 * The saved decode as a DecodeResult. A ghost result older than 24 h is recomputed by the rules
 * (never a model call) from the stored analysis, the current careers_checks row, repost sightings
 * and company stats, then saved back.
 */
export async function getDecodeResult(
  env: Env,
  user: UserRow,
  plan: Plan,
  id: string,
  at: Date,
): Promise<DecodeResult | null> {
  const db = env.DB;
  const r = await db
    .prepare("SELECT * FROM decodes WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .first<DetailRow>();
  if (!r) return null;
  const analysis = JobAnalysisSchema.parse(JSON.parse(r.analysis_json));
  const company = r.company ?? analysis.job.company ?? null;
  const stats = r.company_key
    ? await getCompanyStats(db, {
        companyKey: r.company_key,
        companyName: company ?? r.company_key,
        viewer: { id: user.id, plan },
        at,
      })
    : null;

  const stored = GhostRiskSchema.safeParse(safeJson(r.ghost_json));
  let ghost: GhostRisk;
  if (stored.success && at.getTime() - Date.parse(stored.data.computedAt) <= GHOST_MAX_AGE_MS) {
    ghost = stored.data;
  } else {
    try {
      ghost = await refreshGhost(r);
    } catch (err) {
      // A read of the user's own decode never fails because the refresh could not run.
      console.error("ghost refresh failed", err instanceof Error ? err.name : "unknown");
      if (!stored.success) throw err; // nothing stored to fall back on
      ghost = stored.data;
    }
  }

  async function refreshGhost(r: DetailRow): Promise<GhostRisk> {
    const careersRow = await getCheck(env, r.job_hash);
    const careers: CareersCheck | null = careersRow
      ? toCareersCheck(careersRow)
      : stored.success
        ? stored.data.careers
        : null;
    const sighting = await db
      .prepare(
        `SELECT posted_at, reposted_label FROM job_sightings WHERE job_hash = ?
          ORDER BY (url = ?) DESC, first_seen_at ASC LIMIT 1`,
      )
      .bind(r.job_hash, r.job_url)
      .first<{ posted_at: string | null; reposted_label: number }>();
    const fresh = computeGhostRisk({
      now: at,
      meta: {
        ...(sighting?.posted_at ? { postedAt: sighting.posted_at } : {}),
        ...(sighting?.reposted_label ? { repostedLabel: true } : {}),
      },
      analysis,
      careers: careers ?? pendingCareers(at),
      repostsSeen: await countReposts(db, r.job_hash),
      companyName: company,
      companyStats: stats,
    });
    try {
      await db
        .prepare("UPDATE decodes SET ghost_json = ?, ghost_level = ? WHERE id = ? AND user_id = ?")
        .bind(JSON.stringify(fresh), fresh.level, id, user.id)
        .run();
    } catch (err) {
      console.error("ghost save failed", err instanceof Error ? err.name : "unknown"); // still serve it
    }
    return fresh;
  }

  const match = r.match_json ? ResumeMatchSchema.safeParse(safeJson(r.match_json)) : null;
  return {
    id: r.id,
    jobUrl: r.job_url,
    source: r.source,
    analysis,
    match: match?.success ? match.data : null,
    ghost,
    companyStats: stats,
    status: r.status,
    models: { analysis: r.model_analysis, match: r.model_match },
    cached: await cachedFlags(db, r),
    createdAt: r.created_at,
  };
}

/**
 * Cache flags as the decode's SSE `meta` event reported them, rebuilt from stored rows (not persisted).
 * - match: a cached match implies a cached analysis, so the decode cost exactly 0. Hence
 *   match === (cost_micros = 0 and a match exists). Exact (model prices are > 0).
 * - analysis: cost 0 means fully cached. Otherwise the analysis was cached iff it was already in
 *   the shared job cache, i.e. an earlier decode of the same job (any user) falls inside the cache
 *   TTL. Approximation: an earlier decode since deleted (history cap/TTL, account delete) or an
 *   analysis cached by a decode that failed at the match step reads as "not cached".
 */
async function cachedFlags(
  db: D1Database,
  r: DetailRow,
): Promise<{ analysis: boolean; match: boolean }> {
  const free = r.cost_micros === 0;
  const match = free && r.model_match !== null;
  if (free) return { analysis: true, match };
  const since = new Date(Date.parse(r.created_at) - LIMITS.jobCacheTtlDays * DAY).toISOString();
  const earlier = await db
    .prepare(
      `SELECT 1 AS x FROM decodes
        WHERE job_hash = ? AND id != ? AND created_at > ?
          AND (created_at < ? OR (created_at = ? AND rowid < (SELECT rowid FROM decodes WHERE id = ?)))
        LIMIT 1`,
    )
    .bind(r.job_hash, r.id, since, r.created_at, r.created_at, r.id)
    .first();
  return { analysis: earlier !== null, match };
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

function pendingCareers(at: Date): CareersCheck {
  return {
    status: "pending",
    provider: null,
    boardUrl: null,
    matchedUrl: null,
    firstSeenOpenAt: null,
    closedAt: null,
    checkedAt: at.toISOString(),
  };
}
