import type { AtsProvider, SalaryPeriod, SalarySource } from "@tlda/shared";

export interface Board {
  provider: AtsProvider;
  token: string;
}

export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

/** Everything an ATS call needs. `signal` is a factory so every fetch gets a fresh timeout. */
export interface FetchCtx {
  fetch: Fetcher;
  signal?: () => AbortSignal | undefined;
  /** ATS_BASE_URL_OVERRIDE: dev/e2e mock root. */
  baseUrl?: string;
  /** Body size guard in characters; defaults to CRAWL.maxBoardBytes (Greenhouse: maxBoardBytesGreenhouse). */
  maxBytes?: number;
  /** Postings guard; defaults to CRAWL.maxBoardJobs. */
  maxJobs?: number;
  /** Postings per chunk; defaults to CRAWL.chunkJobs. */
  chunkJobs?: number;
}

/** Pay as stored: integer minor units per year, with the period the source stated. */
export interface SalaryFields {
  min: number | null;
  max: number | null;
  currency: string | null;
  period: SalaryPeriod | null;
  source: SalarySource;
}

export const NO_SALARY: SalaryFields = {
  min: null,
  max: null,
  currency: null,
  period: null,
  source: "none",
};

/** One open role from a list endpoint, normalized across vendors. Descriptions are never kept. */
export interface FetchedJob {
  id: string;
  title: string;
  department: string | null;
  locationRaw: string | null;
  employmentType: string | null;
  url: string;
  /** The ATS's own publish date, ISO. */
  postedAt: string | null;
  /** The ATS says remote / not remote, when it says anything. */
  remoteHint: boolean | null;
  /**
   * undefined: this list does not carry pay at all (Greenhouse; pay comes from the detail call).
   * null: the list carries pay fields but this posting has none structured.
   */
  salary: SalaryFields | null | undefined;
  /** Text to run the pay parser over. Read once per posting, never stored. */
  salaryText: string | null;
  /**
   * Lever's bulleted sections that mention a currency, still HTML. Converting HTML is the costly part, so it is
   * done only when the posting's pay is actually read (`payText`), never on every crawl.
   */
  salaryHtml?: string[];
  /**
   * The posting's description text for tagging (Lever: description, every list section, closing text; Ashby:
   * `descriptionPlain`), built on call and never stored. Absent on Greenhouse lists (the detail call has it).
   */
  tagText?: () => string;
}

export type ListResult =
  | {
      status: "ok";
      /** This chunk's postings (the whole board when it fits in one chunk). */
      jobs: FetchedJob[];
      /** Every usable ATS id on the board in this fetch, sorted. Closures come from this. */
      allIds: string[];
      /** Cursor for the next chunk; null when this is the last (or only) chunk. */
      next: string | null;
      bytes: number;
      parseMs: number;
    }
  | { status: "missing" } // 404: no such board
  | { status: "too_large"; bytes: number }
  | { status: "error"; retryable: boolean; httpStatus: number | null };

export type DetailResult =
  | { status: "ok"; salary: SalaryFields }
  | { status: "gone" } // 404: the posting is no longer there
  | { status: "error"; retryable: boolean };
