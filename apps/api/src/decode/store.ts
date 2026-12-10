/** D1 access for the decode pipeline: job cache, per-user match cache, decode rows, history cap. */
import {
  JobAnalysisSchema,
  PLANS,
  ResumeMatchSchema,
  LIMITS,
  type GhostRisk,
  type JobAnalysis,
  type ModelTier,
  type Plan,
  type ResumeMatch,
  type JobInput,
} from "@tlda/shared";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

export interface CachedAnalysis {
  analysis: JobAnalysis;
  model: string;
}

/** Shared step-1 cache (14 days). A row that no longer parses is treated as a miss. */
export async function getCachedAnalysis(
  db: D1Database,
  hash: string,
  at: Date,
): Promise<CachedAnalysis | null> {
  const row = await db
    .prepare("SELECT analysis_json, model FROM job_cache WHERE job_hash = ? AND expires_at > ?")
    .bind(hash, at.toISOString())
    .first<{ analysis_json: string; model: string }>();
  if (!row) return null;
  try {
    const parsed = JobAnalysisSchema.safeParse(JSON.parse(row.analysis_json));
    return parsed.success ? { analysis: parsed.data, model: row.model } : null;
  } catch {
    return null;
  }
}

export async function touchCachedAnalysis(db: D1Database, hash: string): Promise<void> {
  await db.prepare("UPDATE job_cache SET hits = hits + 1 WHERE job_hash = ?").bind(hash).run();
}

export async function putCachedAnalysis(
  db: D1Database,
  p: {
    hash: string;
    job: JobInput;
    analysis: JobAnalysis;
    model: string;
    costMicros: number;
    at: Date;
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT OR REPLACE INTO job_cache
         (job_hash, url, title, company, analysis_json, model, cost_micros, hits, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    )
    .bind(
      p.hash,
      p.job.url,
      p.job.title,
      p.job.company ?? null,
      JSON.stringify(p.analysis),
      p.model,
      p.costMicros,
      p.at.toISOString(),
      iso(p.at.getTime() + LIMITS.jobCacheTtlDays * DAY),
    )
    .run();
}

/** Per-user match cache on (user_id, job_hash, resume_hash, tier): the user's own earlier decode. */
export async function getCachedMatch(
  db: D1Database,
  p: { userId: string; jobHash: string; resumeHash: string; tier: ModelTier },
): Promise<{ match: ResumeMatch; model: string } | null> {
  const row = await db
    .prepare(
      `SELECT match_json, model_match FROM decodes
        WHERE user_id = ? AND job_hash = ? AND resume_hash = ? AND match_tier = ? AND match_json IS NOT NULL
        ORDER BY created_at DESC LIMIT 1`,
    )
    .bind(p.userId, p.jobHash, p.resumeHash, p.tier)
    .first<{ match_json: string; model_match: string | null }>();
  if (!row) return null;
  try {
    const parsed = ResumeMatchSchema.safeParse(JSON.parse(row.match_json));
    return parsed.success && row.model_match
      ? { match: parsed.data, model: row.model_match }
      : null;
  } catch {
    return null;
  }
}

/** SPEC §6 layer 2: the same user decoding the same job again within 60 s. */
export async function isDuplicate(
  db: D1Database,
  userId: string,
  hash: string,
  at: Date,
): Promise<boolean> {
  const since = iso(at.getTime() - LIMITS.duplicateWindowSeconds * 1000);
  const row = await db
    .prepare(
      "SELECT 1 AS x FROM decodes WHERE user_id = ? AND job_hash = ? AND created_at > ? LIMIT 1",
    )
    .bind(userId, hash, since)
    .first();
  return row !== null;
}

export interface NewDecode {
  id: string;
  userId: string;
  plan: Plan;
  jobHash: string;
  companyKey: string;
  job: JobInput;
  analysis: JobAnalysis;
  ghost: GhostRisk;
  resumeHash: string | null;
  match: ResumeMatch | null;
  matchTier: ModelTier | null;
  modelAnalysis: string;
  modelMatch: string | null;
  costMicros: number;
  at: Date;
}

export async function insertDecode(db: D1Database, d: NewDecode): Promise<void> {
  const ttl = PLANS[d.plan].historyTtlDays;
  const nowIso = d.at.toISOString();
  await db
    .prepare(
      `INSERT INTO decodes
         (id, user_id, job_hash, company_key, job_url, source, title, company, analysis_json, ghost_json,
          ghost_level, resume_hash, match_json, score, has_high_flag, match_tier, model_analysis, model_match,
          cost_micros, status, status_updated_at, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'saved', ?, ?, ?)`,
    )
    .bind(
      d.id,
      d.userId,
      d.jobHash,
      d.companyKey,
      d.job.url,
      d.job.source,
      d.job.title,
      d.job.company ?? null,
      JSON.stringify(d.analysis),
      JSON.stringify(d.ghost),
      d.ghost.level,
      d.resumeHash,
      d.match ? JSON.stringify(d.match) : null,
      d.match?.score ?? null,
      d.analysis.flags.some((f) => f.severity === "high") ? 1 : 0,
      d.matchTier,
      d.modelAnalysis,
      d.modelMatch,
      d.costMicros,
      nowIso,
      nowIso,
      ttl === null ? null : iso(d.at.getTime() + ttl * DAY),
    )
    .run();
}

/**
 * Free history cap (PLANS.free.historyLimit): over the cap, delete the oldest 'saved' decodes.
 * Applied and later statuses are the tracker and are never evicted. The new decode is never the victim.
 */
export async function enforceHistoryCap(
  db: D1Database,
  userId: string,
  plan: Plan,
  keepId: string,
): Promise<number> {
  const limit = PLANS[plan].historyLimit;
  if (limit === null) return 0;
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM decodes WHERE user_id = ?")
    .bind(userId)
    .first<{ n: number }>();
  const excess = (row?.n ?? 0) - limit;
  if (excess <= 0) return 0;
  const res = await db
    .prepare(
      `DELETE FROM decodes WHERE id IN (
         SELECT id FROM decodes WHERE user_id = ? AND status = 'saved' AND id != ?
          ORDER BY created_at ASC, id ASC LIMIT ?)`,
    )
    .bind(userId, keepId, excess)
    .run();
  return res.meta.changes ?? 0;
}
