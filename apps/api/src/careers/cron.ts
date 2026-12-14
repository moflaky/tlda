import type { Env } from "../env";
import { now } from "../lib/clock";
import type { Fetcher } from "./types";

export interface CronSummary {
  /** ATS fetches made this run. */
  fetches: number;
  /** careers_checks rows brought up to date. */
  rechecked: number;
}

export interface CronDeps {
  fetch?: Fetcher;
}

/**
 * Hourly job. A no-op until the I1 crawler replaces it.
 * TODO(I1 crawler): walk the seed list of company boards, fetch each board once per run (budgeted
 * by CAREERS_CHECK.maxFetchesPerCronRun), and record opened / edited / closed / reposted events.
 */
export async function runCareersCron(
  _env: Env,
  _at: Date = now(),
  _deps: CronDeps = {},
): Promise<CronSummary> {
  return { fetches: 0, rechecked: 0 };
}
