/** Thin D1 layer around the pure diff: load the rows it needs, turn its result into one `db.batch()`. */
import { CRAWL } from "@tlda/shared";
import { EXISTING_COLUMNS, type DiffResult, type ExistingPosting } from "./diff";

const DAY_MS = 86_400_000;

/** Open postings (including those missing once) and those closed inside the repost window. */
export async function loadExisting(
  db: D1Database,
  companyId: number,
  now: Date,
): Promise<ExistingPosting[]> {
  const cutoff = new Date(now.getTime() - CRAWL.repostWindowDays * DAY_MS).toISOString();
  const { results } = await db
    .prepare(
      `SELECT ${EXISTING_COLUMNS} FROM postings WHERE company_id = ? AND (closed_at IS NULL OR closed_at >= ?)`,
    )
    .bind(companyId, cutoff)
    .all<ExistingPosting>();
  return results;
}

/** Postings closed before the window whose ids are on the board again (a reopen, not a new posting). */
export async function loadOldClosed(
  db: D1Database,
  companyId: number,
  now: Date,
  atsJobIds: string[],
): Promise<ExistingPosting[]> {
  if (atsJobIds.length === 0) return [];
  const cutoff = new Date(now.getTime() - CRAWL.repostWindowDays * DAY_MS).toISOString();
  const { results } = await db
    .prepare(
      `SELECT ${EXISTING_COLUMNS} FROM postings WHERE company_id = ? AND closed_at < ?
       AND ats_job_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(companyId, cutoff, JSON.stringify(atsJobIds))
    .all<ExistingPosting>();
  return results;
}

/**
 * Of these open postings, the ones a new posting replaced during this crawl: an earlier chunk linked them
 * (`repost_of_id`) and left the closing to the last chunk. Only links from postings first seen after the
 * company's last complete crawl count; an older link (its source closed, then reopened) must still wait for two
 * misses. Uses the partial index `idx_postings_repost_of`; empty input reads nothing.
 */
export async function loadSwapped(
  db: D1Database,
  companyId: number,
  openIds: number[],
): Promise<Set<number>> {
  if (openIds.length === 0) return new Set();
  const { results } = await db
    .prepare(
      `SELECT DISTINCT p.repost_of_id AS id FROM postings p
       WHERE p.repost_of_id IS NOT NULL AND p.company_id = ?1
         AND p.repost_of_id IN (SELECT value FROM json_each(?2))
         AND p.first_seen_at > COALESCE((SELECT last_ok_at FROM companies WHERE id = ?1), '')`,
    )
    .bind(companyId, JSON.stringify(openIds))
    .all<{ id: number }>();
  return new Set(results.map((r) => r.id));
}

const INSERT_COLS = [
  "ats_job_id",
  "title",
  "title_norm",
  "department",
  "location_raw",
  "location_norm",
  "remote",
  "employment_type",
  "salary_min",
  "salary_max",
  "salary_currency",
  "salary_period",
  "salary_source",
  "detail_status",
  "role",
  "city",
  "state",
  "url",
  "change_hash",
  "posted_at",
  "first_seen_at",
  "repost_of_id",
  "baseline",
] as const;

const INSERT_SQL = `INSERT INTO postings (company_id, ${INSERT_COLS.join(", ")})
SELECT ?, ${INSERT_COLS.map((c) => `json_extract(value, '$.${c}')`).join(", ")} FROM json_each(?)`;

/**
 * One row per event, found by the unique (company_id, ats_job_id) index. CROSS JOIN pins the events as the outer
 * loop: with a plain JOIN SQLite read every posting of the company and scanned the events for each. The ORDER BY
 * keeps the insert order of that older plan, which decides the ids, and so the order of events at the same time.
 */
export const EVENT_SQL = `INSERT INTO posting_events (posting_id, kind, at, detail_json)
SELECT p.id, json_extract(e.value, '$.kind'), json_extract(e.value, '$.at'), json_extract(e.value, '$.detail')
FROM json_each(?) e CROSS JOIN postings p ON p.company_id = ? AND p.ats_job_id = json_extract(e.value, '$.job')
ORDER BY p.ats_job_id, e.key`;

const UPDATE_COLS = [
  "title",
  "title_norm",
  "department",
  "location_raw",
  "location_norm",
  "remote",
  "employment_type",
  "salary_min",
  "salary_max",
  "salary_currency",
  "salary_period",
  "salary_source",
  "detail_status",
  "role",
  "city",
  "state",
  "url",
  "change_hash",
] as const;

/**
 * All edited / enriched rows in one statement (UPDATE ... FROM a JSON list), keyed by posting id. A changed
 * title, location or pay (the change hash) sets skills_version to 0: the posting is tagged again. No extra row.
 */
const UPDATE_SQL = `UPDATE postings SET ${UPDATE_COLS.map((c) => `${c} = j.${c}`).join(", ")},
  skills_version = CASE WHEN postings.change_hash IS NOT j.change_hash THEN 0 ELSE postings.skills_version END
FROM (SELECT json_extract(value, '$.id') AS id, ${UPDATE_COLS.map((c) => `json_extract(value, '$.${c}') AS ${c}`).join(", ")}
      FROM json_each(?)) AS j
WHERE postings.id = j.id`;

const BY_IDS = "WHERE id IN (SELECT value FROM json_each(?))";

/**
 * The posting writes of one diff as prepared statements (inserts and events as one JSON-driven statement
 * each, id lists as one statement each). An unchanged board yields none.
 */
export function postingStatements(
  db: D1Database,
  companyId: number,
  diff: DiffResult,
  nowIso: string,
): D1PreparedStatement[] {
  const s: D1PreparedStatement[] = [];
  const ids = (list: number[]) => JSON.stringify(list);
  if (diff.inserts.length) {
    s.push(db.prepare(INSERT_SQL).bind(companyId, JSON.stringify(diff.inserts)));
  }
  if (diff.updates.length) {
    s.push(db.prepare(UPDATE_SQL).bind(JSON.stringify(diff.updates)));
  }
  if (diff.markMissing.length) {
    s.push(
      db
        .prepare(`UPDATE postings SET missing_since = ? ${BY_IDS}`)
        .bind(nowIso, ids(diff.markMissing)),
    );
  }
  if (diff.clearMissing.length) {
    s.push(
      db.prepare(`UPDATE postings SET missing_since = NULL ${BY_IDS}`).bind(ids(diff.clearMissing)),
    );
  }
  if (diff.closes.length) {
    s.push(
      db
        .prepare(`UPDATE postings SET closed_at = COALESCE(missing_since, ?) ${BY_IDS}`)
        .bind(nowIso, ids(diff.closes)),
    );
  }
  if (diff.reopens.length) {
    s.push(
      db
        .prepare(`UPDATE postings SET closed_at = NULL, missing_since = NULL ${BY_IDS}`)
        .bind(ids(diff.reopens)),
    );
  }
  if (diff.events.length) {
    s.push(db.prepare(EVENT_SQL).bind(JSON.stringify(diff.events), companyId));
  }
  return s;
}

/** Run statements as one atomic batch; returns D1 rows written (indexes included) when reported. */
export async function runBatch(db: D1Database, stmts: D1PreparedStatement[]): Promise<number> {
  if (stmts.length === 0) return 0;
  const results = await db.batch(stmts);
  let rows = 0;
  for (const r of results) {
    const m = r.meta as { rows_written?: number; changes?: number } | undefined;
    rows += m?.rows_written ?? m?.changes ?? 0;
  }
  return rows;
}
