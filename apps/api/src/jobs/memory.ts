/** Job memory (SPEC §4.2 step 2) and repost detection (SPEC §4.3). */
import type { JobAnalysis, JobInput } from "@tlda/shared";
import { nowIso } from "../lib/clock";
import { jobHash } from "./validate";
import { normalizeCompany, normalizeTitle } from "./normalize";
import { hamming, simhash64 } from "./simhash";

/** SPEC §4.3 near-duplicate threshold (not in @tlda/shared plans.ts; flagged in report). */
export const REPOST_HAMMING_MAX = 6;

/**
 * Upper bound on near-duplicate rows examined per company+title (few in practice). Kept under
 * D1's ~100 bound-parameter limit, since the cluster is bound into one IN (...) query.
 */
const MAX_CANDIDATES = 90;

/**
 * Upserts the job and records this (url, posted_at) sighting. Idempotent for the same
 * (job_hash, url): the sighting is inserted once; decode_count counts decodes and always grows.
 * `usState` comes from the analysis when there is one (SPEC §4.1: analysis `usState`), never
 * guessed from the free-text location.
 */
export async function rememberJob(
  db: D1Database,
  job: JobInput,
  analysis?: { job: Pick<JobAnalysis["job"], "usState"> } | null,
): Promise<{ jobHash: string }> {
  const hash = await jobHash(job.text);
  const at = nowIso();
  const companyKey = normalizeCompany(job.company ?? "");
  await db.batch([
    db
      .prepare(
        `INSERT INTO jobs (job_hash, company_key, company_name, title, title_norm, simhash, us_state, first_seen_at, last_seen_at, decode_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
         ON CONFLICT(job_hash) DO UPDATE SET
           last_seen_at = excluded.last_seen_at,
           decode_count = decode_count + 1,
           us_state = COALESCE(excluded.us_state, jobs.us_state)`,
      )
      .bind(
        hash,
        companyKey,
        job.company ?? null,
        job.title,
        normalizeTitle(job.title),
        simhash64(job.text),
        analysis?.job.usState ?? null,
        at,
        at,
      ),
    db
      .prepare(
        `INSERT INTO job_sightings (job_hash, url, source, posted_at, reposted_label, first_seen_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(job_hash, url) DO NOTHING`,
      )
      .bind(
        hash,
        job.url,
        job.source,
        job.meta.postedAt ?? null,
        job.meta.repostedLabel ? 1 : 0,
        at,
      ),
  ]);
  return { jobHash: hash };
}

/**
 * repostsSeen for computeGhostRisk (SPEC §4.3).
 *
 * Call AFTER rememberJob() for the current decode, so this job's own sighting is counted.
 *
 * Cluster = this job plus every job with the same company_key + title_norm and a different
 * job_hash whose simhash is within REPOST_HAMMING_MAX bits (SQL narrows, the Worker checks Hamming).
 * Count distinct (url, posted_at) sightings across the whole cluster and subtract 1: the first
 * listing is the original, every further distinct listing is a repost.
 *
 * Examples: A at /1 -> 0. A re-decoded at /1 -> 0. A at /1 then /2 -> 1. A at /1, near-duplicate
 * A' at /3 -> 1; adding A at /2 -> 2. A different role or company -> 0.
 * Identical text under two companies shares one job_hash (jobs PK), so it is treated as one posting.
 * Note job_sightings is keyed (job_hash, url), so a new posted_at on an already-seen URL is not stored.
 */
export async function countReposts(db: D1Database, hash: string): Promise<number> {
  const self = await db
    .prepare("SELECT company_key, title_norm, simhash FROM jobs WHERE job_hash = ?")
    .bind(hash)
    .first<{ company_key: string; title_norm: string; simhash: string }>();
  if (!self) return 0;

  const { results } = await db
    .prepare(
      "SELECT job_hash, simhash FROM jobs WHERE company_key = ? AND title_norm = ? AND job_hash != ? ORDER BY last_seen_at DESC LIMIT ?",
    )
    .bind(self.company_key, self.title_norm, hash, MAX_CANDIDATES)
    .all<{ job_hash: string; simhash: string }>();

  const cluster = [
    hash,
    ...results
      .filter((r) => hamming(self.simhash, r.simhash) <= REPOST_HAMMING_MAX)
      .map((r) => r.job_hash),
  ];
  const placeholders = cluster.map(() => "?").join(",");
  const sightings = await db
    .prepare(`SELECT url, posted_at FROM job_sightings WHERE job_hash IN (${placeholders})`)
    .bind(...cluster)
    .all<{ url: string; posted_at: string | null }>();

  const distinct = new Set(sightings.results.map((s) => `${s.url}\u0000${s.posted_at ?? ""}`));
  return Math.max(0, distinct.size - 1);
}
