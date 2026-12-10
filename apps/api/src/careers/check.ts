import type { CareersCheck } from "@tlda/shared";
import type { Env } from "../env";
import { jobHash } from "../jobs/validate";
import { normalizeCompany } from "../jobs/normalize";
import { now } from "../lib/clock";
import { fetchBoard } from "./clients";
import { invalidateCompanyBoard, resolveBoard } from "./resolve";
import {
  boardCols,
  getCheck,
  plusRecheck,
  settleFromBoard,
  toCareersCheck,
  upsertStatement,
  type CareersRow,
} from "./store";
import type { BoardFetchResult, CareersJob, FetchCtx, Fetcher } from "./types";

export interface CareersCheckOptions {
  /** Whole-check deadline (resolve + fetches). Past it the status is "pending" and cron finishes the job. */
  timeoutMs: number;
  fetch?: Fetcher;
}

/**
 * Looks for the job on the company's own board, upserts careers_checks and returns the result.
 * Never throws on network trouble: a slow or failing ATS yields status "pending".
 */
export async function careersCheck(
  env: Env,
  job: CareersJob,
  opts: CareersCheckOptions,
): Promise<CareersCheck> {
  const at = now();
  const iso = at.toISOString();
  const signal = AbortSignal.timeout(opts.timeoutMs);
  const ctx: FetchCtx = {
    fetch: opts.fetch ?? ((input, init) => globalThis.fetch(input, init)),
    signal: () => signal,
    ...(env.ATS_BASE_URL_OVERRIDE ? { baseUrl: env.ATS_BASE_URL_OVERRIDE } : {}),
  };

  const hash = await jobHash(job.text);
  const companyKey = job.company ? normalizeCompany(job.company) : "";
  const prior = await getCheck(env, hash);
  const base = { job_hash: hash, company_key: companyKey };
  const save = async (row: CareersRow): Promise<CareersCheck> => {
    await upsertStatement(env, row).run();
    return toCareersCheck(row);
  };
  const terminal = (over: Partial<CareersRow>): CareersRow => ({
    ...base,
    ...boardCols(null),
    status: "no_board",
    matched_job_id: null,
    matched_url: null,
    first_seen_open_at: prior?.first_seen_open_at ?? null,
    closed_at: prior?.closed_at ?? null,
    checked_at: iso,
    next_check_at: null,
    ...over,
  });
  /** Couldn't finish: keep whatever good history exists, otherwise leave a pending row for the cron. */
  const pending = (over: Partial<CareersRow> = {}): Promise<CareersCheck> =>
    prior && prior.status !== "pending"
      ? Promise.resolve(toCareersCheck(prior))
      : save(terminal({ status: "pending", next_check_at: iso, ...over }));

  const res = await resolveBoard(env, job, ctx, at);

  if (res.kind === "none") return save(terminal({}));
  if (res.kind === "error") return pending();

  if (res.kind === "page") {
    return save({
      ...base,
      ...boardCols(res.board),
      status: "found_open",
      matched_job_id: res.jobId,
      matched_url: job.url,
      first_seen_open_at: prior?.first_seen_open_at ?? iso,
      closed_at: null,
      checked_at: iso,
      next_check_at: plusRecheck(at),
    });
  }

  // A slug-guess hit already holds the list; don’t fetch it twice.
  const listed: BoardFetchResult = res.listed
    ? { status: "ok", jobs: res.listed }
    : await fetchBoard(res.board, ctx);
  if (listed.status === "missing") {
    await invalidateCompanyBoard(env, companyKey); // stale or mistyped token: re-resolve next time
    return save(terminal({}));
  }
  if (listed.status === "error") {
    return pending({ ...boardCols(res.board), matched_job_id: res.jobId });
  }
  return save(
    settleFromBoard(
      prior,
      { ...base, board: res.board },
      listed.jobs,
      { id: res.jobId ?? prior?.matched_job_id, title: job.title, location: job.location },
      at,
    ),
  );
}
