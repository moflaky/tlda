import type { AtsProvider, JobInput } from "@tlda/shared";

export interface Board {
  provider: AtsProvider;
  token: string;
}

/** One open role from a provider's public list endpoint, normalized across vendors. */
export interface BoardJob {
  id: string;
  title: string;
  location: string | null;
  url: string;
}

export type BoardFetchResult =
  | { status: "ok"; jobs: BoardJob[] }
  | { status: "missing" } // 404: no such board
  | { status: "error" }; // timeout, network, 5xx, unparseable

export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

/** Everything an ATS call needs. `signal` is a factory so a cron run gets a fresh timeout per fetch. */
export interface FetchCtx {
  fetch: Fetcher;
  signal?: () => AbortSignal | undefined;
  /** ATS_BASE_URL_OVERRIDE: dev/e2e mock root. */
  baseUrl?: string;
}

/** The slice of a decoded job the careers check reads. */
export type CareersJob = Pick<JobInput, "url" | "source" | "title" | "text"> & {
  company?: string | undefined;
  location?: string | undefined;
  meta?: Pick<NonNullable<JobInput["meta"]>, "applyUrl"> | undefined;
};
