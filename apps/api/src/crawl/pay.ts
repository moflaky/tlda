/**
 * Pay rounds. A daily crawl checks pay on at most 30 Greenhouse postings (one detail call each) or `payTextChars` of
 * Ashby / Lever descriptions, so a board with 700 postings would take weeks. When a crawl leaves pay unchecked it
 * queues a round: the same check again and nothing else, chained until the board is done.
 *
 * Rounds share one row budget per UTC day, `meta.pay_budget`, reserved before a message is queued. The dispatcher
 * sets its cap every hour from what first crawls need, so rounds never take rows from first crawls.
 */
import { CRAWL, type CrawlMessage } from "@tlda/shared";
import { fetchBoardList, fetchGreenhouseDetail } from "./ats";
import { payText, payTextSize, textPay } from "./compensation";
import { pool, type CompanyRow, type CrawlDeps } from "./crawl";
import { changeHash, TextBudget, type ExistingPosting } from "./diff";
import { NO_SALARY, type SalaryFields } from "./types";

/** Today's cap on pay-round rows. While companies wait for a first crawl, their whole budget is held back. */
export function payRowCap(firstCrawlRowsToday: number, firstCrawlsWaiting: boolean): number {
  const held = firstCrawlsWaiting
    ? Math.max(CRAWL.firstCrawlRowBudgetPerDay, firstCrawlRowsToday)
    : firstCrawlRowsToday;
  return Math.max(0, Math.min(CRAWL.payRowsPerDay, CRAWL.firstCrawlAndPayRowsPerDay - held));
}

/** Set the day's cap; what is already used today stays, a new day starts at 0. One row written. */
export async function setPayBudget(db: D1Database, day: string, cap: number): Promise<void> {
  await db
    .prepare(
      `INSERT INTO meta (key, value) VALUES ('pay_budget', json_object('day', ?1, 'cap', ?2, 'used', 0))
       ON CONFLICT (key) DO UPDATE SET value = json_object('day', ?1, 'cap', ?2, 'used',
         CASE WHEN json_extract(value, '$.day') = ?1 THEN json_extract(value, '$.used') ELSE 0 END)`,
    )
    .bind(day, cap)
    .run();
}

/** Reserve rows from today's budget in one statement, so rounds running at once cannot overspend it. */
async function reserve(db: D1Database, day: string, rows: number): Promise<boolean> {
  const hit = await db
    .prepare(
      `UPDATE meta SET value = json_set(value, '$.used', json_extract(value, '$.used') + ?1)
       WHERE key = 'pay_budget' AND json_extract(value, '$.day') = ?2
         AND json_extract(value, '$.used') + ?1 <= json_extract(value, '$.cap')
       RETURNING key`,
    )
    .bind(rows, day)
    .first();
  return hit !== null;
}

/**
 * Queue pay round `round` for a board with `left` unchecked postings, if today's budget has room. Never throws:
 * a round that is not queued is only a delay until the board's next daily crawl.
 */
export async function queuePayRound(
  deps: CrawlDeps,
  msg: Pick<CrawlMessage, "companyId" | "runId">,
  round: number,
  left: number,
): Promise<boolean> {
  if (!deps.enqueue || left <= 0 || round > CRAWL.maxPayRounds) return false;
  try {
    // A full round's rows whatever is left (one per posting, plus this budget row): the cap then also bounds the
    // number of messages, and so queue operations.
    const rows = CRAWL.payPostingsPerRound + 1;
    if (!(await reserve(deps.db, deps.now().toISOString().slice(0, 10), rows))) return false;
    await deps.enqueue({ ...msg, pay: round });
    return true;
  } catch {
    return false;
  }
}

type PayRow = Pick<
  ExistingPosting,
  | "id"
  | "ats_job_id"
  | "title"
  | "department"
  | "location_raw"
  | "employment_type"
  | "salary_source"
  | "detail_status"
  | "change_hash"
>;

interface PayResult {
  id: number;
  /** The row as read: a crawl that changed it in the meantime wins, and this result is dropped. */
  was: string;
  was_status: string;
  status: "done" | "n/a";
  s: SalaryFields;
  hash: string;
}

const settle = (r: PayRow, status: PayResult["status"], s: SalaryFields): PayResult => ({
  id: r.id,
  was: r.change_hash,
  was_status: r.detail_status,
  status,
  s,
  hash: changeHash({
    title: r.title,
    department: r.department,
    location_raw: r.location_raw,
    employment_type: r.employment_type,
    salary_min: s.min,
    salary_max: s.max,
    salary_currency: s.currency,
    salary_period: s.period,
  }),
});

/** The `detail_status` test in SQL, the same rule as `payUnread` in diff.ts. */
const unreadSql = (ats: CompanyRow["ats"]) =>
  ats === "greenhouse"
    ? "detail_status = 'pending'"
    : "(detail_status = 'pending' OR (detail_status = 'n/a' AND salary_source = 'none'))";

/** Check pay on the next postings of one board and store it. Touches no other field, event, company or run row. */
export async function runPayRound(
  deps: CrawlDeps,
  company: CompanyRow,
  runId: number,
  round: number,
): Promise<{ checked: number; queued: boolean }> {
  const none = { checked: 0, queued: false };
  try {
    const { db } = deps;
    const { results: rows } = await db
      .prepare(
        `SELECT id, ats_job_id, title, department, location_raw, employment_type, salary_source, detail_status,
                change_hash
         FROM postings WHERE company_id = ? AND closed_at IS NULL AND ${unreadSql(company.ats)}
         ORDER BY posted_at DESC, id DESC`,
      )
      .bind(company.id)
      .all<PayRow>();
    if (rows.length === 0) return none;

    const ctx = {
      fetch: deps.fetch,
      ...(deps.signal ? { signal: deps.signal } : {}),
      ...(deps.baseUrl ? { baseUrl: deps.baseUrl } : {}),
      ...(deps.maxBytes ? { maxBytes: deps.maxBytes } : {}),
      ...(deps.maxJobs ? { maxJobs: deps.maxJobs } : {}),
    };
    let eligible = rows.length;
    const out: PayResult[] = [];
    let backedOff = false;

    if (company.ats === "greenhouse") {
      const todo = rows.slice(0, deps.detailBudget ?? CRAWL.detailFetchesPerRun);
      await pool(todo, deps.detailConcurrency ?? 3, async (row) => {
        const r = await fetchGreenhouseDetail(company.board_token, row.ats_job_id, ctx);
        if (r.status === "ok") out.push(settle(row, "done", r.salary));
        else if (r.status === "gone") out.push(settle(row, "n/a", NO_SALARY));
        else if (r.retryable) backedOff = true;
        return !backedOff;
      });
    } else {
      // Ashby and Lever carry the description in the list, so one list call serves the round.
      const list = await fetchBoardList(
        { provider: company.ats, token: company.board_token },
        { ...ctx, chunkJobs: deps.maxJobs ?? CRAWL.maxBoardJobs },
      );
      if (list.status !== "ok") return none;
      const jobs = new Map(list.jobs.map((j) => [j.id, j]));
      const text = new TextBudget(deps.textChars);
      // Gone from the board, or its pay field was filled since: the next daily crawl records that.
      const todo = rows.flatMap((row) => {
        const job = jobs.get(row.ats_job_id);
        return job && !job.salary ? [{ row, job }] : [];
      });
      eligible = todo.length;
      for (const { row, job } of todo.slice(0, CRAWL.payPostingsPerRound)) {
        if (!text.take(payTextSize(job))) break;
        out.push(settle(row, "done", textPay(payText(job))));
      }
    }
    if (out.length === 0) return none;

    await db
      .prepare(
        `UPDATE postings SET salary_min = j.min, salary_max = j.max, salary_currency = j.currency,
           salary_period = j.period, salary_source = j.source, detail_status = j.status, change_hash = j.hash,
           skills_version = CASE WHEN postings.change_hash IS NOT j.hash THEN 0 ELSE postings.skills_version END
         FROM (SELECT json_extract(value, '$.id') AS id, json_extract(value, '$.status') AS status,
                 json_extract(value, '$.hash') AS hash, json_extract(value, '$.s.min') AS min,
                 json_extract(value, '$.s.max') AS max, json_extract(value, '$.s.currency') AS currency,
                 json_extract(value, '$.s.period') AS period, json_extract(value, '$.s.source') AS source,
                 json_extract(value, '$.was') AS was, json_extract(value, '$.was_status') AS was_status
               FROM json_each(?)) AS j
         WHERE postings.id = j.id AND postings.change_hash = j.was AND postings.detail_status = j.was_status`,
      )
      .bind(JSON.stringify(out))
      .run();

    const left = eligible - out.length;
    const queued = backedOff
      ? false
      : await queuePayRound(deps, { companyId: company.id, runId }, round + 1, left);
    return { checked: out.length, queued };
  } catch {
    return none;
  }
}
