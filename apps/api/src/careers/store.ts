import { CAREERS_CHECK, type AtsProvider, type CareersCheck } from "@tlda/shared";
import type { Env } from "../env";
import { boardUrl } from "./detect";
import type { Board, BoardJob } from "./types";
import { matchJob, type MatchQuery } from "./match";

export interface CareersRow {
  job_hash: string;
  company_key: string;
  provider: string | null;
  board_url: string | null;
  status: CareersCheck["status"];
  matched_job_id: string | null;
  matched_url: string | null;
  first_seen_open_at: string | null;
  closed_at: string | null;
  checked_at: string;
  next_check_at: string | null;
}

const HOUR_MS = 3_600_000;

export const plusRecheck = (at: Date): string =>
  new Date(at.getTime() + CAREERS_CHECK.recheckHours * HOUR_MS).toISOString();

export async function getCheck(env: Env, jobHash: string): Promise<CareersRow | null> {
  return env.DB.prepare("SELECT * FROM careers_checks WHERE job_hash = ?")
    .bind(jobHash)
    .first<CareersRow>();
}

export function upsertStatement(env: Env, r: CareersRow) {
  return env.DB.prepare(
    `INSERT INTO careers_checks (job_hash, company_key, provider, board_url, status, matched_job_id,
       matched_url, first_seen_open_at, closed_at, checked_at, next_check_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(job_hash) DO UPDATE SET company_key = excluded.company_key,
       provider = excluded.provider, board_url = excluded.board_url, status = excluded.status,
       matched_job_id = excluded.matched_job_id, matched_url = excluded.matched_url,
       first_seen_open_at = excluded.first_seen_open_at, closed_at = excluded.closed_at,
       checked_at = excluded.checked_at, next_check_at = excluded.next_check_at`,
  ).bind(
    r.job_hash,
    r.company_key,
    r.provider,
    r.board_url,
    r.status,
    r.matched_job_id,
    r.matched_url,
    r.first_seen_open_at,
    r.closed_at,
    r.checked_at,
    r.next_check_at,
  );
}

export function toCareersCheck(r: CareersRow): CareersCheck {
  return {
    status: r.status,
    provider: (r.provider as AtsProvider | null) ?? null,
    boardUrl: r.board_url,
    matchedUrl: r.matched_url,
    firstSeenOpenAt: r.first_seen_open_at,
    closedAt: r.closed_at,
    checkedAt: r.checked_at,
  };
}

export function boardCols(board: Board | null): Pick<CareersRow, "provider" | "board_url"> {
  return board
    ? { provider: board.provider, board_url: boardUrl(board) }
    : { provider: null, board_url: null };
}

/** A role we have seen open on the board and can no longer find is closed; otherwise not_found. */
export function settleFromBoard(
  prior: CareersRow | null,
  base: Pick<CareersRow, "job_hash" | "company_key"> & { board: Board },
  jobs: readonly BoardJob[],
  query: MatchQuery,
  at: Date,
): CareersRow {
  const iso = at.toISOString();
  const common = { ...base, ...boardCols(base.board), checked_at: iso };
  const match = matchJob(jobs, query);
  if (match) {
    return {
      ...common,
      status: "found_open",
      matched_job_id: match.id,
      matched_url: match.url,
      first_seen_open_at: prior?.first_seen_open_at ?? iso,
      closed_at: null,
      next_check_at: plusRecheck(at),
    };
  }
  const wasOpen = prior?.first_seen_open_at != null;
  return {
    ...common,
    status: wasOpen ? "closed" : "not_found",
    matched_job_id: prior?.matched_job_id ?? query.id ?? null,
    matched_url: prior?.matched_url ?? null,
    first_seen_open_at: prior?.first_seen_open_at ?? null,
    closed_at: wasOpen ? (prior?.closed_at ?? iso) : null,
    next_check_at: null,
  };
}
