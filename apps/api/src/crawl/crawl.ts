/** One board crawl: fetch -> parse -> diff -> one `db.batch()` -> company and run counters. */
import { CRAWL, type AtsProvider, type CompanyCrawlStatus, type CrawlMessage } from "@tlda/shared";
import { fetchBoardList, fetchGreenhouseDetail } from "./ats";
import { diffBoard, payUnread, pendingDetailCandidates, type DetailOutcome } from "./diff";
import { queuePayRound } from "./pay";
import { afterCrawlTag } from "./tag";
import type { Fetcher } from "./types";
import { loadExisting, loadOldClosed, loadSwapped, postingStatements, runBatch } from "./writer";

export interface CompanyRow {
  id: number;
  slug: string;
  ats: AtsProvider;
  board_token: string;
  retired_at: string | null;
  last_status: CompanyCrawlStatus | null;
  last_crawled_at: string | null;
  first_ok_at: string | null;
  missing_streak: number;
}

export const COMPANY_COLUMNS =
  "id, slug, ats, board_token, retired_at, last_status, last_crawled_at, first_ok_at, missing_streak";

export interface CrawlDeps {
  db: D1Database;
  fetch: Fetcher;
  /** The clock; tests pass a fake. */
  now: () => Date;
  /** ATS_BASE_URL_OVERRIDE. */
  baseUrl?: string | undefined;
  /** A fresh timeout signal per fetch. */
  signal?: (() => AbortSignal | undefined) | undefined;
  maxBytes?: number | undefined;
  maxJobs?: number | undefined;
  /** Postings per chunk (tests); defaults to CRAWL.chunkJobs. */
  chunkJobs?: number | undefined;
  /** Queues the next chunk of a big board. Required only when a board has more than one chunk. */
  enqueue?: ((msg: CrawlMessage) => Promise<unknown>) | undefined;
  detailBudget?: number | undefined;
  detailConcurrency?: number | undefined;
  /** Description characters read for pay per run (tests); defaults to CRAWL.payTextChars. */
  textChars?: number | undefined;
  /** Postings per tag round (tests); defaults to the sizing in CRAWL (tag*). */
  tagBatch?: number | undefined;
}

export interface CrawlStats {
  bytes: number;
  jobs: number;
  /** JSON.parse + normalizing the list. */
  parseMs: number;
  /** parse + diff (the pure CPU work; D1 and fetch time are not included). */
  parseDiffMs: number;
  /** D1 rows written by the postings batch, company and run rows included. */
  rowsWritten: number;
  opened: number;
  closed: number;
  edited: number;
  reposted: number;
  reopened: number;
  enriched: number;
  detailFetches: number;
  /** 0-based index of this chunk, and whether more follow. */
  chunk: number;
  moreChunks: boolean;
}

export interface CrawlResult {
  status: CompanyCrawlStatus;
  /** True when nothing was recorded and the caller should retry later (429 / 5xx / timeout). */
  retry: boolean;
  stats: CrawlStats;
}

const emptyStats = (): CrawlStats => ({
  bytes: 0,
  jobs: 0,
  parseMs: 0,
  parseDiffMs: 0,
  rowsWritten: 0,
  opened: 0,
  closed: 0,
  edited: 0,
  reposted: 0,
  reopened: 0,
  enriched: 0,
  detailFetches: 0,
  chunk: 0,
  moreChunks: false,
});

const day = (iso: string) => iso.slice(0, 10);

function runStatement(
  db: D1Database,
  runId: number,
  c: { ok: number; failed: number; seen: number; opened: number; closed: number },
  nowIso: string,
) {
  return db
    .prepare(
      `UPDATE crawl_runs SET companies_ok = companies_ok + ?, companies_failed = companies_failed + ?,
       postings_seen = postings_seen + ?, postings_opened = postings_opened + ?, postings_closed = postings_closed + ?,
       finished_at = CASE WHEN companies_ok + companies_failed + ? >= companies_dispatched THEN ? ELSE finished_at END
       WHERE id = ?`,
    )
    .bind(c.ok, c.failed, c.seen, c.opened, c.closed, c.ok + c.failed, nowIso, runId);
}

/** Run `fn` over `items` with at most `limit` in flight. */
export async function pool<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<boolean>,
): Promise<void> {
  let next = 0;
  let stop = false;
  const worker = async () => {
    while (!stop && next < items.length) {
      const item = items[next++]!;
      if (!(await fn(item))) stop = true;
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, limit) }, worker));
}

/**
 * Crawl one company. Records the outcome and returns it, except a retryable failure before the final
 * attempt: that records nothing (`retry: true`) so the queue can redeliver. Never throws.
 * A failed, missing or too_large crawl changes no posting.
 */
export async function crawlCompany(
  deps: CrawlDeps,
  company: CompanyRow,
  runId: number,
  opts: { finalAttempt: boolean; after?: string | undefined; chunk?: number | undefined },
): Promise<CrawlResult> {
  const { db } = deps;
  const stats = emptyStats();
  const board = { provider: company.ats, token: company.board_token };
  const ctx = {
    fetch: deps.fetch,
    ...(deps.signal ? { signal: deps.signal } : {}),
    ...(deps.baseUrl ? { baseUrl: deps.baseUrl } : {}),
    ...(deps.maxBytes ? { maxBytes: deps.maxBytes } : {}),
    ...(deps.maxJobs ? { maxJobs: deps.maxJobs } : {}),
    ...(deps.chunkJobs ? { chunkJobs: deps.chunkJobs } : {}),
  };
  stats.chunk = opts.chunk ?? 0;
  const finish = async (
    status: CompanyCrawlStatus,
    company_sql: D1PreparedStatement | null,
    counts: { ok: number; failed: number; seen: number; opened: number; closed: number },
    posting: D1PreparedStatement[] = [],
  ): Promise<CrawlResult> => {
    stats.rowsWritten = await runBatch(db, [
      ...posting,
      ...(company_sql ? [company_sql] : []),
      runStatement(db, runId, counts, deps.now().toISOString()),
    ]);
    return { status, retry: false, stats };
  };
  const failed = { ok: 0, failed: 1, seen: 0, opened: 0, closed: 0 };

  try {
    const now = deps.now();
    const nowIso = now.toISOString();
    const list = await fetchBoardList(board, ctx, { after: opts.after });

    if (list.status === "error") {
      if (list.retryable && !opts.finalAttempt) return { status: "error", retry: true, stats };
      return await finish(
        "error",
        db
          .prepare("UPDATE companies SET last_crawled_at = ?, last_status = 'error' WHERE id = ?")
          .bind(nowIso, company.id),
        failed,
      );
    }

    if (list.status === "missing") {
      const sameDay =
        company.last_status === "missing" &&
        company.last_crawled_at !== null &&
        day(company.last_crawled_at) === day(nowIso);
      const streak = sameDay ? company.missing_streak : company.missing_streak + 1;
      const retired = streak >= CRAWL.retireAfterMissingStreak ? nowIso : company.retired_at;
      return await finish(
        "missing",
        db
          .prepare(
            "UPDATE companies SET last_crawled_at = ?, last_status = 'missing', missing_streak = ?, retired_at = ? WHERE id = ?",
          )
          .bind(nowIso, streak, retired, company.id),
        failed,
      );
    }

    if (list.status === "too_large") {
      stats.bytes = list.bytes;
      return await finish(
        "too_large",
        db
          .prepare(
            "UPDATE companies SET last_crawled_at = ?, last_status = 'too_large' WHERE id = ?",
          )
          .bind(nowIso, company.id),
        failed,
      );
    }

    // ok
    stats.bytes = list.bytes;
    stats.jobs = list.jobs.length;
    stats.parseMs = list.parseMs;
    const lastChunk = list.next === null;
    const chunked = !lastChunk || opts.after !== undefined;
    stats.moreChunks = !lastChunk;

    const existing = await loadExisting(db, company.id, now);
    // A 200 with no postings for a board that had plenty is more likely a vendor glitch than a mass closure.
    if (
      list.allIds.length === 0 &&
      existing.filter((r) => r.closed_at === null).length >= CRAWL.emptyBoardGuardMin
    ) {
      return await finish(
        "error",
        db
          .prepare("UPDATE companies SET last_crawled_at = ?, last_status = 'error' WHERE id = ?")
          .bind(nowIso, company.id),
        failed,
        [
          db
            .prepare("UPDATE crawl_runs SET notes = COALESCE(notes || '; ', '') || ? WHERE id = ?")
            .bind(`empty board: ${company.slug}`, runId),
        ],
      );
    }
    if (company.first_ok_at !== null) {
      const known = new Set(existing.map((r) => r.ats_job_id));
      const unknown = list.jobs.filter((j) => !known.has(j.id)).map((j) => j.id);
      existing.push(...(await loadOldClosed(db, company.id, now, unknown)));
    }

    // Greenhouse pay: details for new and still-pending postings, within the per-run budget.
    const details = new Map<string, DetailOutcome>();
    let backedOff = false;
    if (company.ats === "greenhouse") {
      const budget = deps.detailBudget ?? CRAWL.detailFetchesPerRun;
      const todo = pendingDetailCandidates(existing, list.jobs, budget);
      await pool(todo, deps.detailConcurrency ?? 3, async (job) => {
        stats.detailFetches++;
        const r = await fetchGreenhouseDetail(company.board_token, job.id, ctx);
        if (r.status === "ok") details.set(job.id, r.salary);
        else if (r.status === "gone") details.set(job.id, "n/a");
        if (r.status === "error" && r.retryable) backedOff = true;
        return !backedOff; // back off for this run on 429 / 5xx / timeout
      });
    }

    // A chunked crawl judges "absent" against the whole board and defers every closure to the last chunk.
    let chunkInput: { allIds: Set<string>; final: boolean; swapped: Set<number> } | null = null;
    if (chunked) {
      const allIds = new Set(list.allIds);
      const absentOpen = existing
        .filter((r) => r.closed_at === null && !allIds.has(r.ats_job_id))
        .map((r) => r.id);
      chunkInput = {
        allIds,
        final: lastChunk,
        swapped: await loadSwapped(db, company.id, absentOpen),
      };
    }
    const t0 = performance.now();
    const diff = diffBoard({
      existing,
      fetched: list.jobs,
      details,
      now,
      baselineCrawl: company.first_ok_at === null,
      ats: company.ats,
      ...(deps.textChars ? { textChars: deps.textChars } : {}),
      ...(chunkInput ?? {}),
    });
    stats.parseDiffMs = list.parseMs + (performance.now() - t0);
    const statements = postingStatements(db, company.id, diff, nowIso); // not timed: client-side only
    Object.assign(stats, {
      opened: diff.stats.opened,
      closed: diff.stats.closed,
      edited: diff.stats.edited,
      reposted: diff.stats.reposted,
      reopened: diff.stats.reopened,
      enriched: diff.stats.enriched,
    });

    if (!lastChunk) {
      // Not the last chunk: record what changed and queue the next. The company stays as it was (no `ok`, no
      // `open_count`), so a chain that breaks later has closed nothing and claims no success.
      const counts = {
        ok: 0,
        failed: 0,
        seen: diff.stats.seen,
        opened: diff.stats.opened,
        closed: 0,
      };
      if (!deps.enqueue) throw new Error("no queue to chain the next chunk");
      const result = await finish("ok", null, counts, statements);
      await deps.enqueue({
        companyId: company.id,
        runId,
        after: list.next!,
        chunk: (opts.chunk ?? 0) + 1,
      });
      return result;
    }

    // Pay still to check on this board: stored rows (earlier chunks included) and this run's, less what it settled.
    const settled = new Set(
      diff.updates.filter((u) => u.detail_status !== "pending").map((u) => u.id),
    );
    const onBoard = new Set(list.allIds);
    const payLeft =
      diff.inserts.filter((i) => i.detail_status === "pending").length +
      existing.filter(
        (r) =>
          r.closed_at === null &&
          onBoard.has(r.ats_job_id) &&
          payUnread(r, company.ats) &&
          !settled.has(r.id),
      ).length;

    const result = await finish(
      "ok",
      db
        .prepare(
          `UPDATE companies SET last_crawled_at = ?, last_ok_at = ?, last_status = 'ok', missing_streak = 0,
           first_ok_at = COALESCE(first_ok_at, ?), open_count = ? WHERE id = ?`,
        )
        .bind(nowIso, nowIso, nowIso, diff.openCount, company.id),
      {
        ok: 1,
        failed: 0,
        seen: diff.stats.seen,
        opened: diff.stats.opened,
        closed: diff.stats.closed,
      },
      statements,
    );
    if (payLeft > 0 && !backedOff) {
      await queuePayRound(deps, { companyId: company.id, runId }, 1, payLeft);
    }
    // Skills of new and changed postings: its own rounds, after pay, never inside the crawl's CPU budget.
    await afterCrawlTag(deps, company, runId, list.bytes);
    return result;
  } catch {
    // D1 or an unexpected bug: treat as a retryable failure; never throw out of a queue consumer.
    if (!opts.finalAttempt) return { status: "error", retry: true, stats };
    try {
      return await finish(
        "error",
        db
          .prepare("UPDATE companies SET last_crawled_at = ?, last_status = 'error' WHERE id = ?")
          .bind(deps.now().toISOString(), company.id),
        failed,
      );
    } catch {
      return { status: "error", retry: false, stats };
    }
  }
}
