/**
 * Tag rounds (stack fit, SF-10). A round reads the descriptions of a few pending postings of ONE board, extracts the
 * skills they ask for with the shared rules, and stores them in `postings.skills`. Built like the pay rounds:
 * queued after a board's daily crawl, chained until the board is done, with its own row budget per UTC day.
 *
 * - Pending: the role is one that gets tagged, the posting is open, and either it was tagged with an older
 *   `SKILLS_VERSION` / marked stale by a change to its title, location or pay (`skills_version` below the current
 *   one), or it was never tagged and first seen after tagging began (`meta.tag_since`). Older never-tagged postings
 *   are left to the local backfill.
 * - Size: tagging one posting costs about 0.4 ms (Lever, Ashby) or 1 ms (Greenhouse) of the 10 ms CPU limit. A Lever
 *   or Ashby round re-parses the whole list first, so a round tags `floor((8 - parseMs) / 0.4)` postings, and a board
 *   whose list is over `tagMaxListBytes` is skipped here (counted as `skipped_large`). Greenhouse tags 6 a round.
 * - A failed round writes nothing and closes nothing: only the `skills` columns are ever written, and only for rows
 *   whose `change_hash` is still the one that was read.
 * - The description is read in memory and never stored; only the extracted tags are.
 */
import {
  CRAWL,
  ROLE_FAMILIES,
  SKILLS_VERSION,
  extractJobFacts,
  extractSkills,
  isTaggedRole,
  type CrawlMessage,
  type FitSkills,
} from "@tlda/shared";
import { fetchBoardList, fetchGreenhouseContent, greenhouseTagText } from "./ats";
import { pool, type CompanyRow, type CrawlDeps } from "./crawl";

const TAGGED = ROLE_FAMILIES.filter((r) => isTaggedRole(r));
/** `role IN ('software', ...)`: built from the shared role list, so the SQL never drifts from `isTaggedRole`. */
export const ROLE_SQL = `role IN (${TAGGED.map((r) => `'${r}'`).join(", ")})`;

/** The tag budget row, `meta.tag_budget`. */
export interface TagBudget {
  day: string;
  cap: number;
  used: number;
  msgs: number;
}

/** Today's cap on tag-round rows: none while any company waits for its first crawl. */
export function tagRowCap(firstCrawlsWaiting: boolean): number {
  return firstCrawlsWaiting ? 0 : CRAWL.tagRowsPerDay;
}

/**
 * Set the day's cap; what is already used today stays, a new day starts at 0. Also records when tagging began
 * (`meta.tag_since`, first call only): postings first seen before it are not tagged by the Worker.
 */
export async function setTagBudget(
  db: D1Database,
  day: string,
  cap: number,
  nowIso: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO meta (key, value) VALUES ('tag_budget', json_object('day', ?1, 'cap', ?2, 'used', 0, 'msgs', 0))
       ON CONFLICT (key) DO UPDATE SET value = json_object('day', ?1, 'cap', ?2,
         'used', CASE WHEN json_extract(value, '$.day') = ?1 THEN json_extract(value, '$.used') ELSE 0 END,
         'msgs', CASE WHEN json_extract(value, '$.day') = ?1 THEN json_extract(value, '$.msgs') ELSE 0 END)`,
    )
    .bind(day, cap)
    .run();
  await db
    .prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('tag_since', ?)")
    .bind(nowIso)
    .run();
}

/** Reserve rows and one message from today's budget in one statement, so rounds running at once cannot overspend. */
async function reserve(db: D1Database, day: string, rows: number): Promise<boolean> {
  const hit = await db
    .prepare(
      `UPDATE meta SET value = json_set(value, '$.used', json_extract(value, '$.used') + ?1,
                                        '$.msgs', json_extract(value, '$.msgs') + 1)
       WHERE key = 'tag_budget' AND json_extract(value, '$.day') = ?2
         AND json_extract(value, '$.used') + ?1 <= json_extract(value, '$.cap')
         AND json_extract(value, '$.msgs') + 1 <= ?3
       RETURNING key`,
    )
    .bind(rows, day, CRAWL.tagMessagesPerDay)
    .first();
  return hit !== null;
}

/** True when today's budget exists and has a cap above 0. Cheap guard before any bookkeeping write. */
async function budgetOpen(db: D1Database, day: string): Promise<boolean> {
  const hit = await db
    .prepare(
      `SELECT 1 AS ok FROM meta WHERE key = 'tag_budget' AND json_extract(value, '$.day') = ?
         AND json_extract(value, '$.cap') > 0`,
    )
    .bind(day)
    .first();
  return hit !== null;
}

const perRound = (ats: CompanyRow["ats"]): number =>
  ats === "greenhouse" ? CRAWL.tagGreenhousePerRound : CRAWL.tagPostingsPerRoundMax;

/**
 * Queue tag round `round` for a board with `left` pending postings, if today's budget has room. Never throws: a
 * round that is not queued is only a delay until the board's next daily crawl.
 */
export async function queueTagRound(
  deps: CrawlDeps,
  company: Pick<CompanyRow, "id" | "ats">,
  runId: number,
  round: number,
  left: number,
): Promise<boolean> {
  if (!deps.enqueue || left <= 0 || round > CRAWL.maxTagRounds) return false;
  try {
    // One row per posting a round can tag, plus the budget row and the day's stats row.
    const rows = Math.min(left, deps.tagBatch ?? perRound(company.ats)) + 2;
    if (!(await reserve(deps.db, deps.now().toISOString().slice(0, 10), rows))) return false;
    const msg: CrawlMessage = { companyId: company.id, runId, tag: round };
    await deps.enqueue(msg);
    return true;
  } catch {
    return false;
  }
}

/** The pending-posting test in SQL. ?1 company, ?2 SKILLS_VERSION, ?3 `meta.tag_since` (or '9999' if unset). */
const PENDING_WHERE = `company_id = ?1 AND closed_at IS NULL AND ${ROLE_SQL}
  AND (skills_version < ?2 OR (skills_version IS NULL AND first_seen_at >= ?3))`;
const SINCE = "COALESCE((SELECT value FROM meta WHERE key = 'tag_since'), '9999')";

interface PendingRow {
  id: number;
  ats_job_id: string;
  title: string;
  change_hash: string;
  skills: string | null;
  skills_version: number | null;
}

async function pendingRows(db: D1Database, companyId: number): Promise<PendingRow[]> {
  const { results } = await db
    .prepare(
      `SELECT id, ats_job_id, title, change_hash, skills, skills_version FROM postings
       WHERE ${PENDING_WHERE.replace("?3", SINCE)} ORDER BY id DESC LIMIT ${CRAWL.maxBoardJobs}`,
    )
    .bind(companyId, SKILLS_VERSION)
    .all<PendingRow>();
  return results;
}

export async function countPending(db: D1Database, companyId: number): Promise<number> {
  const r = await db
    .prepare(`SELECT COUNT(*) AS n FROM postings WHERE ${PENDING_WHERE.replace("?3", SINCE)}`)
    .bind(companyId, SKILLS_VERSION)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

/** The compact JSON stored in `postings.skills`: `FitSkills` from `@tlda/shared` (r, o, n, y, f). */
export function skillsJson(text: string, title: string, company = ""): string {
  const read = text.slice(0, CRAWL.tagTextChars);
  const x = extractSkills(read, title, company);
  const f = extractJobFacts(read);
  const out: FitSkills = {
    r: x.required,
    o: x.one_of,
    n: x.nice,
    y: x.years,
    ...(f.length ? { f } : {}),
  };
  return JSON.stringify(out);
}

/** Add to the day's counters, `meta.tag_stats:<day>`. One row written. */
const statsStatement = (
  db: D1Database,
  day: string,
  c: { tagged: number; failed: number; skippedLarge: number },
) =>
  db
    .prepare(
      `INSERT INTO meta (key, value) VALUES ('tag_stats:' || ?1,
         json_object('tagged', ?2, 'failed', ?3, 'skipped_large', ?4))
       ON CONFLICT (key) DO UPDATE SET value = json_object(
         'tagged', json_extract(value, '$.tagged') + ?2,
         'failed', json_extract(value, '$.failed') + ?3,
         'skipped_large', json_extract(value, '$.skipped_large') + ?4)`,
    )
    .bind(day, c.tagged, c.failed, c.skippedLarge);

interface TagResult {
  id: number;
  /** The change hash as read: a crawl that changed the posting in the meantime wins, and this result is dropped. */
  was: string;
  skills: string;
}

const WRITE_SQL = `UPDATE postings SET skills = j.skills, skills_version = ?2
  FROM (SELECT json_extract(value, '$.id') AS id, json_extract(value, '$.was') AS was,
               json_extract(value, '$.skills') AS skills FROM json_each(?1)) AS j
  WHERE postings.id = j.id AND postings.change_hash = j.was`;

export interface TagOutcome {
  tagged: number;
  failed: number;
  skippedLarge: number;
  queued: boolean;
}

/** Tag the next pending postings of one board. Touches no other column, event, company or run row. */
export async function runTagRound(
  deps: CrawlDeps,
  company: CompanyRow,
  runId: number,
  round: number,
): Promise<TagOutcome> {
  const out: TagOutcome = { tagged: 0, failed: 0, skippedLarge: 0, queued: false };
  try {
    const { db } = deps;
    const day = deps.now().toISOString().slice(0, 10);
    const rows = await pendingRows(db, company.id);
    if (rows.length === 0) return out;

    const ctx = {
      fetch: deps.fetch,
      ...(deps.signal ? { signal: deps.signal } : {}),
      ...(deps.baseUrl ? { baseUrl: deps.baseUrl } : {}),
      ...(deps.maxBytes ? { maxBytes: deps.maxBytes } : {}),
      ...(deps.maxJobs ? { maxJobs: deps.maxJobs } : {}),
    };
    const results: TagResult[] = [];
    let backedOff = false;

    if (company.ats === "greenhouse") {
      // The detail response has the description (and, when this board's pay is also pending, the next daily crawl
      // or pay round makes its own call: tag rounds never touch pay).
      const todo = rows.slice(0, deps.tagBatch ?? CRAWL.tagGreenhousePerRound);
      await pool(todo, deps.detailConcurrency ?? 3, async (row) => {
        const r = await fetchGreenhouseContent(company.board_token, row.ats_job_id, ctx);
        if (r.status === "ok") {
          results.push({
            id: row.id,
            was: row.change_hash,
            skills: skillsJson(greenhouseTagText(r.html), row.title, company.board_token),
          });
        } else if (r.status === "error") {
          out.failed++;
          if (r.retryable) backedOff = true;
        } // gone: the next daily crawl closes it
        return !backedOff;
      });
    } else {
      const list = await fetchBoardList(
        { provider: company.ats, token: company.board_token },
        { ...ctx, chunkJobs: deps.maxJobs ?? CRAWL.maxBoardJobs },
      );
      if (list.status !== "ok") {
        out.failed = Math.min(rows.length, perRound(company.ats));
        await db.batch([statsStatement(db, day, out)]).catch(() => undefined);
        return out;
      }
      const room = Math.floor((CRAWL.tagCpuBudgetMs - list.parseMs) / CRAWL.tagMsPerPosting);
      const n = Math.min(deps.tagBatch ?? CRAWL.tagPostingsPerRoundMax, room);
      if (list.bytes > CRAWL.tagMaxListBytes || n <= 0) {
        out.skippedLarge = rows.length;
        await db.batch([statsStatement(db, day, out)]).catch(() => undefined);
        return out;
      }
      const jobs = new Map(list.jobs.map((j) => [j.id, j]));
      for (const row of rows) {
        if (results.length >= n) break;
        const job = jobs.get(row.ats_job_id);
        if (!job?.tagText) continue; // gone from the board: the next daily crawl records that
        results.push({
          id: row.id,
          was: row.change_hash,
          skills: skillsJson(job.tagText(), row.title, company.board_token),
        });
      }
    }

    out.tagged = results.length;
    if (results.length === 0 && out.failed === 0) return out;
    const stmts = [statsStatement(db, day, out)];
    if (results.length) {
      stmts.unshift(db.prepare(WRITE_SQL).bind(JSON.stringify(results), SKILLS_VERSION));
    }
    await db.batch(stmts);

    const left = rows.length - results.length;
    out.queued =
      backedOff || results.length === 0
        ? false
        : await queueTagRound(deps, company, runId, round + 1, left);
    return out;
  } catch {
    return { tagged: 0, failed: 0, skippedLarge: 0, queued: false };
  }
}

/**
 * After a board's last crawl chunk: queue the first tag round if the board has pending postings. A Lever or Ashby
 * board whose list is too large is not queued; its pending postings are counted as `skipped_large` instead.
 * Writes nothing while tagging is closed (no budget for today, or cap 0 because a board awaits its first crawl).
 */
export async function afterCrawlTag(
  deps: CrawlDeps,
  company: Pick<CompanyRow, "id" | "ats">,
  runId: number,
  listBytes: number,
): Promise<void> {
  try {
    const day = deps.now().toISOString().slice(0, 10);
    if (!(await budgetOpen(deps.db, day))) return;
    const pending = await countPending(deps.db, company.id);
    if (pending === 0) return;
    if (company.ats !== "greenhouse" && listBytes > CRAWL.tagMaxListBytes) {
      await statsStatement(deps.db, day, { tagged: 0, failed: 0, skippedLarge: pending }).run();
      return;
    }
    await queueTagRound(deps, company, runId, 1, pending);
  } catch {
    // tagging is optional; the crawl's result stands
  }
}

/** One day's tag counters for the report, and the postings still pending anywhere (a scan, once a day). */
export async function tagReport(
  db: D1Database,
  day: string,
): Promise<{ tagged: number; failed: number; skippedLarge: number; pending: number }> {
  const stats = await db
    .prepare("SELECT value FROM meta WHERE key = ?")
    .bind(`tag_stats:${day}`)
    .first<{ value: string }>();
  const s = stats ? (JSON.parse(stats.value) as Record<string, number>) : {};
  const pending = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM postings
       WHERE closed_at IS NULL AND ${ROLE_SQL}
         AND (skills_version < ?1 OR (skills_version IS NULL AND first_seen_at >= ${SINCE}))`,
    )
    .bind(SKILLS_VERSION)
    .first<{ n: number }>();
  return {
    tagged: s.tagged ?? 0,
    failed: s.failed ?? 0,
    skippedLarge: s.skipped_large ?? 0,
    pending: pending?.n ?? 0,
  };
}
