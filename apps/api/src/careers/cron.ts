import { CAREERS_CHECK, CROWD } from "@tlda/shared";
import type { Env } from "../env";
import { now } from "../lib/clock";
import { fetchBoard } from "./clients";
import { detectAts } from "./detect";
import { resolveBoardByCompany } from "./resolve";
import { boardCols, settleFromBoard, upsertStatement, type CareersRow } from "./store";
import type { Board, BoardJob, FetchCtx, Fetcher } from "./types";

const DAY_MS = 86_400_000;
/** Per-fetch deadline in the cron (no user is waiting; the Worker's wall clock is the real limit). */
const CRON_FETCH_TIMEOUT_MS = 8_000;
const BATCH_SIZE = 50;

export interface CronSummary {
  /** ATS fetches made this run (always <= CAREERS_CHECK.maxFetchesPerCronRun). */
  fetches: number;
  /** careers_checks rows brought up to date. */
  rechecked: number;
  /** Rows that went found_open -> closed. */
  closed: number;
  /** Rows dropped from the schedule because nobody decoded the job in 30 days. */
  unwatched: number;
  /** Applications auto-marked no_response. */
  noResponse: number;
}

export interface CronDeps {
  fetch?: Fetcher;
}

interface DueRow extends CareersRow {
  title: string | null;
}

async function runBatches(env: Env, stmts: D1PreparedStatement[]): Promise<void> {
  for (let i = 0; i < stmts.length; i += BATCH_SIZE) {
    await env.DB.batch(stmts.slice(i, i + BATCH_SIZE));
  }
}

/** Applications still `applied` 30 days after the last status change become `no_response` (via auto). */
export async function markNoResponse(env: Env, at: Date): Promise<number> {
  const iso = at.toISOString();
  const cutoff = new Date(at.getTime() - CROWD.autoNoResponseDays * DAY_MS).toISOString();
  const { results } = await env.DB.prepare(
    "SELECT id FROM decodes WHERE status = 'applied' AND status_updated_at <= ?",
  )
    .bind(cutoff)
    .all<{ id: string }>();
  const stmts: D1PreparedStatement[] = [];
  for (const { id } of results) {
    stmts.push(
      env.DB.prepare(
        `UPDATE decodes SET status = 'no_response', status_updated_at = ?, next_followup_at = NULL,
           followup_mark = NULL WHERE id = ? AND status = 'applied'`,
      ).bind(iso, id),
      env.DB.prepare(
        `INSERT INTO status_events (decode_id, status, via, at)
         SELECT ?, 'no_response', 'auto', ?
         WHERE EXISTS (SELECT 1 FROM decodes WHERE id = ? AND status = 'no_response' AND status_updated_at = ?)`,
      ).bind(id, iso, id, iso),
    );
  }
  await runBatches(env, stmts);
  return results.length;
}

/**
 * Hourly job (SPEC §4.2). Re-checks due careers_checks oldest first, one board fetch per company
 * board, at most maxFetchesPerCronRun fetches, then auto-marks stale applications.
 */
export async function runCareersCron(
  env: Env,
  at: Date = now(),
  deps: CronDeps = {},
): Promise<CronSummary> {
  const iso = at.toISOString();
  const summary: CronSummary = { fetches: 0, rechecked: 0, closed: 0, unwatched: 0, noResponse: 0 };
  summary.noResponse = await markNoResponse(env, at);

  // Stop watching jobs nobody decoded in the last 30 days.
  const watchSince = new Date(at.getTime() - 30 * DAY_MS).toISOString();
  const dropped = await env.DB.prepare(
    `UPDATE careers_checks SET next_check_at = NULL
     WHERE next_check_at IS NOT NULL AND next_check_at < ?
       AND NOT EXISTS (SELECT 1 FROM decodes d WHERE d.job_hash = careers_checks.job_hash AND d.created_at > ?)`,
  )
    .bind(iso, watchSince)
    .run();
  summary.unwatched = dropped.meta.changes ?? 0;

  const realFetch: Fetcher = deps.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const budgeted: Fetcher = (input, init) => {
    if (summary.fetches >= CAREERS_CHECK.maxFetchesPerCronRun) {
      return Promise.reject(new Error("careers cron fetch budget exhausted"));
    }
    summary.fetches++;
    return realFetch(input, init);
  };
  const ctx: FetchCtx = {
    fetch: budgeted,
    signal: () => AbortSignal.timeout(CRON_FETCH_TIMEOUT_MS),
    ...(env.ATS_BASE_URL_OVERRIDE ? { baseUrl: env.ATS_BASE_URL_OVERRIDE } : {}),
  };

  const { results: due } = await env.DB.prepare(
    `SELECT c.*, (SELECT d.title FROM decodes d WHERE d.job_hash = c.job_hash
                   ORDER BY d.created_at DESC LIMIT 1) AS title
     FROM careers_checks c
     WHERE c.next_check_at IS NOT NULL AND c.next_check_at < ?
     ORDER BY c.next_check_at ASC LIMIT 1000`,
  )
    .bind(iso)
    .all<DueRow>();

  // Group by board so one fetch serves every watched job there; Map keeps oldest-first order.
  const groups = new Map<string, { board: Board; rows: DueRow[] }>();
  const resolved = new Map<string, Board | "none" | "error">();
  const prefetched = new Map<string, BoardJob[]>();
  const pendingWrites: D1PreparedStatement[] = [];

  for (const row of due) {
    let board = row.board_url ? (detectAts(row.board_url)?.board ?? null) : null;
    if (!board) {
      // Never resolved (fetch timed out at decode time): consult the cache / slug guesses once per company.
      let outcome = resolved.get(row.company_key);
      if (!outcome) {
        const r = row.company_key
          ? await resolveBoardByCompany(env, row.company_key, ctx, at)
          : { kind: "none" as const };
        outcome = r.kind === "board" ? r.board : r.kind;
        if (r.kind === "board" && r.listed) {
          prefetched.set(`${r.board.provider}:${r.board.token}`, r.listed);
        }
        resolved.set(row.company_key, outcome);
      }
      if (outcome === "error") continue;
      if (outcome === "none") {
        pendingWrites.push(
          upsertStatement(env, {
            ...row,
            ...boardCols(null),
            status: "no_board",
            checked_at: iso,
            next_check_at: null,
          }),
        );
        summary.rechecked++;
        continue;
      }
      board = outcome;
    }
    const key = `${board.provider}:${board.token}`;
    const group = groups.get(key) ?? { board, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  await runBatches(env, pendingWrites);

  for (const [key, { board, rows }] of groups) {
    let jobs = prefetched.get(key);
    if (!jobs) {
      if (summary.fetches >= CAREERS_CHECK.maxFetchesPerCronRun) break;
      const listed = await fetchBoard(board, ctx);
      if (listed.status === "error") continue; // timeout / 5xx: leave due, next run retries
      if (listed.status === "missing") {
        // A 404 board is a bad token, not a closed job. Never close on it: drop the cached board and
        // send the rows back to pending with no board, so the next run re-resolves the company.
        const writes = [...new Set(rows.map((r) => r.company_key))].map((k) =>
          env.DB.prepare("DELETE FROM company_boards WHERE company_key = ?").bind(k),
        );
        for (const row of rows) {
          writes.push(
            upsertStatement(env, {
              ...row,
              ...boardCols(null),
              status: "pending",
              checked_at: iso,
              next_check_at: iso,
            }),
          );
        }
        await runBatches(env, writes);
        continue;
      }
      jobs = listed.jobs;
    }
    const writes = rows.map((row) => {
      const next = settleFromBoard(
        row,
        { job_hash: row.job_hash, company_key: row.company_key, board },
        jobs,
        { id: row.matched_job_id, title: row.title ?? "" },
        at,
      );
      if (next.status === "closed" && row.status !== "closed") summary.closed++;
      summary.rechecked++;
      return upsertStatement(env, next);
    });
    await runBatches(env, writes);
  }
  return summary;
}
