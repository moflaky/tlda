/**
 * The diff engine: current D1 rows + a successful board fetch + a timestamp in, a list of writes and events
 * out. Pure (no D1, no clock, no network) so every row of the I1-DESIGN diff table is unit-testable.
 * Only called after a SUCCESSFUL fetch; a failed or too_large crawl never reaches it, so it closes nothing.
 */
import {
  CRAWL,
  normalizeLocation,
  normalizeTitle,
  roleFamily,
  type PostingEventKind,
  type RoleFamily,
} from "@tlda/shared";
import { payText, payTextSize, textPay } from "./compensation";
import { NO_SALARY, type FetchedJob, type SalaryFields } from "./types";

const DAY_MS = 86_400_000;

/** The columns of a stored posting the diff reads (snake_case = the D1 row as returned). */
export interface ExistingPosting {
  id: number;
  ats_job_id: string;
  title: string;
  title_norm: string;
  department: string | null;
  location_raw: string | null;
  location_norm: string | null;
  employment_type: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: "year" | "month" | "hour" | null;
  salary_source: "structured" | "parsed" | "none";
  detail_status: "pending" | "done" | "n/a";
  change_hash: string;
  missing_since: string | null;
  closed_at: string | null;
  first_seen_at: string;
}

export const EXISTING_COLUMNS =
  "id, ats_job_id, title, title_norm, department, location_raw, location_norm, employment_type, " +
  "salary_min, salary_max, salary_currency, salary_period, salary_source, detail_status, change_hash, " +
  "missing_since, closed_at, first_seen_at";

/** A posting's tracked and derived columns, ready to bind. */
export interface PostingFields {
  title: string;
  title_norm: string;
  department: string | null;
  location_raw: string | null;
  location_norm: string | null;
  remote: 0 | 1 | null;
  employment_type: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: "year" | "month" | "hour" | null;
  salary_source: "structured" | "parsed" | "none";
  detail_status: "pending" | "done" | "n/a";
  /** Derived by the shared rules from the tracked fields; not part of change_hash. */
  role: RoleFamily;
  city: string | null;
  state: string | null;
  url: string;
  change_hash: string;
}

export interface PostingInsert extends PostingFields {
  ats_job_id: string;
  posted_at: string | null;
  first_seen_at: string;
  repost_of_id: number | null;
  baseline: 0 | 1;
}

export interface PostingUpdate extends PostingFields {
  id: number;
}

export interface DiffEvent {
  /** The posting's ATS id; the writer joins it to the posting row. */
  job: string;
  kind: PostingEventKind;
  at: string;
  detail: string | null;
}

export interface DiffStats {
  seen: number;
  opened: number;
  closed: number;
  edited: number;
  reposted: number;
  reopened: number;
  enriched: number;
}

export interface DiffResult {
  inserts: PostingInsert[];
  updates: PostingUpdate[];
  /** Posting ids: set `missing_since = now`. */
  markMissing: number[];
  /** Posting ids: seen again after one miss, `missing_since = NULL`. */
  clearMissing: number[];
  /** Posting ids: second consecutive miss, `closed_at = missing_since`. */
  closes: number[];
  /** Posting ids of closed postings that reappeared: `closed_at = NULL, missing_since = NULL`. */
  reopens: number[];
  events: DiffEvent[];
  /** Open postings after these writes (missing-once ones are still open). */
  openCount: number;
  stats: DiffStats;
}

/** What the Greenhouse detail call found for one posting. */
export type DetailOutcome = SalaryFields | "n/a";

export interface DiffInput {
  existing: ExistingPosting[];
  fetched: FetchedJob[];
  /** Detail results by ATS job id, for postings whose pay was fetched this run. */
  details?: ReadonlyMap<string, DetailOutcome>;
  now: Date;
  /** True on the company's first successful crawl: everything inserted is baseline. */
  baselineCrawl: boolean;
  /** `greenhouse` list jobs carry no pay; their detail_status starts `pending`. */
  ats: "greenhouse" | "lever" | "ashby";
  /**
   * Chunked crawl: `fetched` is only this chunk's slice; `allIds` is every ATS id on the board in this fetch.
   * "Not on the board" is judged against `allIds`, never against the slice. Absent = default `fetched` ids.
   */
  allIds?: ReadonlySet<string>;
  /**
   * False for every chunk but the last of a chunked crawl: nothing is closed or marked missing, and a live swap
   * (new id replacing an absent one) only links the repost; the old posting is closed by the last chunk.
   * Default true (an unchunked crawl is its own last chunk).
   */
  final?: boolean;
  /** Open postings an earlier chunk of this crawl already linked a repost to (`repost_of_id` points at them). */
  swapped?: ReadonlySet<number>;
  /** Description characters this run may read for pay (Ashby, Lever). Default CRAWL.payTextChars. */
  textChars?: number;
}

/* ───────────── hashing (sync: the crawl has a 10 ms CPU budget) ───────────── */

function cyrb(str: string, seed: number): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** 106-bit non-cryptographic hash as hex; only used to notice that tracked fields changed. */
export function hashFields(parts: readonly (string | number | null)[]): string {
  const s = JSON.stringify(parts);
  return cyrb(s, 0).toString(16).padStart(14, "0") + cyrb(s, 1).toString(16).padStart(14, "0");
}

type Tracked = Pick<
  PostingFields,
  | "title"
  | "department"
  | "location_raw"
  | "employment_type"
  | "salary_min"
  | "salary_max"
  | "salary_currency"
  | "salary_period"
>;

/** Tracked fields for change_hash: title, department, location, employment type, pay. Nothing else. */
export function changeHash(t: Tracked): string {
  return hashFields([
    t.title,
    t.department,
    t.location_raw,
    t.employment_type,
    t.salary_min,
    t.salary_max,
    t.salary_currency,
    t.salary_period,
  ]);
}

/* ───────────── helpers ───────────── */

/**
 * True when a stored posting's pay is still to be looked up.
 * Greenhouse: `pending` until its detail call. Ashby and Lever: `pending` when a run had no room to read the
 * description, and `n/a` without pay for rows stored before descriptions were read (they become `done`).
 */
export function payUnread(
  row: Pick<ExistingPosting, "detail_status" | "salary_source">,
  ats: DiffInput["ats"],
): boolean {
  if (row.detail_status === "pending") return true;
  return ats !== "greenhouse" && row.detail_status === "n/a" && row.salary_source === "none";
}

/** Room left for reading descriptions in one run. The first read is always allowed, however long the text. */
export class TextBudget {
  private used = 0;
  constructor(private readonly max: number = CRAWL.payTextChars) {}
  take(chars: number): boolean {
    if (this.used > 0 && this.used + chars > this.max) return false;
    this.used += chars;
    return true;
  }
}

/** Which postings need a Greenhouse detail call: new ids and stored postings still `pending`. Newest first. */
export function pendingDetailCandidates(
  existing: readonly ExistingPosting[],
  fetched: readonly FetchedJob[],
  limit: number,
): FetchedJob[] {
  const byId = new Map(existing.map((r) => [r.ats_job_id, r]));
  const out = fetched.filter((j) => {
    const row = byId.get(j.id);
    return row ? row.closed_at === null && row.detail_status === "pending" : true;
  });
  const ts = (j: FetchedJob) => (j.postedAt ? Date.parse(j.postedAt) : 0);
  out.sort((a, b) => ts(b) - ts(a) || Number(b.id) - Number(a.id) || (a.id < b.id ? 1 : -1));
  return out.slice(0, Math.max(0, limit));
}

function salaryFor(
  job: FetchedJob,
  row: ExistingPosting | undefined,
  detail: DetailOutcome | undefined,
  text: TextBudget,
): { s: SalaryFields; detailStatus: "pending" | "done" | "n/a" } {
  const fromRow = (): SalaryFields =>
    row
      ? {
          min: row.salary_min,
          max: row.salary_max,
          currency: row.salary_currency,
          period: row.salary_period,
          source: row.salary_source,
        }
      : NO_SALARY;

  if (job.salary) {
    return { s: job.salary, detailStatus: row?.detail_status === "done" ? "done" : "n/a" };
  }
  if (job.salary === null) {
    // The list carries pay fields and this posting has no structured pay: read its description, once.
    const read = !row || row.salary_source === "structured" || payUnread(row, "ashby");
    if (!read) return { s: fromRow(), detailStatus: row.detail_status };
    const size = payTextSize(job);
    if (size === 0) return { s: NO_SALARY, detailStatus: "done" };
    if (text.take(size)) return { s: textPay(payText(job)), detailStatus: "done" };
    // No room left in this run: say "not checked yet" rather than "no pay". A row stored before descriptions were
    // read keeps its `n/a` (no write); a later run or a pay round reads it.
    const keep = row && row.salary_source !== "structured";
    return { s: NO_SALARY, detailStatus: keep ? row.detail_status : "pending" };
  }
  // undefined: Greenhouse. Pay arrives through the detail call.
  const pending = !row || row.detail_status === "pending";
  if (pending && detail !== undefined) {
    return detail === "n/a"
      ? { s: NO_SALARY, detailStatus: "n/a" }
      : { s: detail, detailStatus: "done" };
  }
  return { s: fromRow(), detailStatus: row ? row.detail_status : "pending" };
}

interface Resolved {
  s: SalaryFields;
  detailStatus: "pending" | "done" | "n/a";
  hash: string;
}

/** Pay, detail status and change hash from raw fields only: cheap, so unchanged postings skip normalizing. */
function resolve(
  job: FetchedJob,
  row: ExistingPosting | undefined,
  detail: DetailOutcome | undefined,
  text: TextBudget,
): Resolved {
  const { s, detailStatus } = salaryFor(job, row, detail, text);
  const hash = changeHash({
    title: job.title,
    department: job.department,
    location_raw: job.locationRaw,
    employment_type: job.employmentType,
    salary_min: s.min,
    salary_max: s.max,
    salary_currency: s.currency,
    salary_period: s.period,
  });
  return { s, detailStatus, hash };
}

type LocationMemo = Map<string, ReturnType<typeof normalizeLocation>>;

function buildFields(job: FetchedJob, r: Resolved, memo: LocationMemo): PostingFields {
  let loc: ReturnType<typeof normalizeLocation> | null = null;
  if (job.locationRaw) {
    loc = memo.get(job.locationRaw) ?? normalizeLocation(job.locationRaw);
    memo.set(job.locationRaw, loc);
  }
  const remote: 0 | 1 | null = job.remoteHint ? 1 : loc ? (loc.remote ? 1 : 0) : null;
  const titleNorm = normalizeTitle(job.title);
  return {
    title: job.title,
    title_norm: titleNorm,
    department: job.department,
    location_raw: job.locationRaw,
    location_norm: loc ? loc.norm : null,
    remote,
    employment_type: job.employmentType,
    salary_min: r.s.min,
    salary_max: r.s.max,
    salary_currency: r.s.currency,
    salary_period: r.s.period,
    salary_source: r.s.source,
    detail_status: r.detailStatus,
    role: roleFamily(titleNorm),
    city: loc?.city ?? null,
    state: loc?.state ?? null,
    url: job.url,
    change_hash: r.hash,
  };
}

const salaryOf = (t: {
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: string | null;
}) => ({
  min: t.salary_min,
  max: t.salary_max,
  currency: t.salary_currency,
  period: t.salary_period,
});

/** Changed tracked fields: names for all, old → new values only for title, location, department, salary. */
function editDetail(
  row: ExistingPosting,
  next: PostingFields,
  includeSalary: boolean,
): string | null {
  const fields: string[] = [];
  const changes: Record<string, [unknown, unknown]> = {};
  const check = (name: string, a: unknown, b: unknown, show: boolean) => {
    if (JSON.stringify(a) === JSON.stringify(b)) return;
    fields.push(name);
    if (show) changes[name] = [a, b];
  };
  check("title", row.title, next.title, true);
  check("department", row.department, next.department, true);
  check("location", row.location_raw, next.location_raw, true);
  check("employment_type", row.employment_type, next.employment_type, false);
  if (includeSalary) check("salary", salaryOf(row), salaryOf(next), true);
  return fields.length ? JSON.stringify({ fields, changes }) : null;
}

/* ───────────── the diff ───────────── */

export function diffBoard(input: DiffInput): DiffResult {
  const { existing, now, baselineCrawl } = input;
  const nowIso = now.toISOString();
  const cutoff = now.getTime() - CRAWL.repostWindowDays * DAY_MS;
  const details = input.details ?? new Map<string, DetailOutcome>();
  const text = new TextBudget(input.textChars);

  // One entry per ATS id, first wins.
  const fetched: FetchedJob[] = [];
  const fetchedIds = new Set<string>();
  for (const j of input.fetched) {
    if (fetchedIds.has(j.id)) continue;
    fetchedIds.add(j.id);
    fetched.push(j);
  }

  const present = input.allIds ?? fetchedIds;
  const final = input.final ?? true;
  const swapped = input.swapped ?? new Set<number>();

  const byId = new Map<string, ExistingPosting>();
  for (const r of existing) byId.set(r.ats_job_id, r);

  // Repost candidates: postings closed inside the window, newest close first per (title, location).
  const closedByKey = new Map<string, ExistingPosting[]>();
  for (const r of existing) {
    if (r.closed_at === null || present.has(r.ats_job_id)) continue;
    if (!(Date.parse(r.closed_at) >= cutoff)) continue;
    const key = `${r.title_norm}\u0001${r.location_norm ?? ""}`;
    const list = closedByKey.get(key);
    if (list) list.push(r);
    else closedByKey.set(key, [r]);
  }
  for (const list of closedByKey.values()) {
    list.sort((a, b) => Date.parse(b.closed_at!) - Date.parse(a.closed_at!) || b.id - a.id);
  }

  // Live swaps: open postings absent from THIS crawl (just gone, or already missing once). A new id with
  // the same title and location takes the most recently first-seen one; each is consumed at most once.
  const absentByKey = new Map<string, ExistingPosting[]>();
  for (const r of existing) {
    if (r.closed_at !== null || present.has(r.ats_job_id) || swapped.has(r.id)) continue;
    const key = `${r.title_norm}\u0001${r.location_norm ?? ""}`;
    const list = absentByKey.get(key);
    if (list) list.push(r);
    else absentByKey.set(key, [r]);
  }
  for (const list of absentByKey.values()) {
    list.sort((a, b) => Date.parse(b.first_seen_at) - Date.parse(a.first_seen_at) || b.id - a.id);
  }
  const consumed = new Set<number>();

  const memo: LocationMemo = new Map();
  const out: DiffResult = {
    inserts: [],
    updates: [],
    markMissing: [],
    clearMissing: [],
    closes: [],
    reopens: [],
    events: [],
    openCount: 0,
    stats: {
      seen: fetched.length,
      opened: 0,
      closed: 0,
      edited: 0,
      reposted: 0,
      reopened: 0,
      enriched: 0,
    },
  };

  for (const job of fetched) {
    const row = byId.get(job.id);
    const detail = details.get(job.id);

    if (!row) {
      const f = buildFields(job, resolve(job, undefined, detail, text), memo);
      const key = `${f.title_norm}\u0001${f.location_norm ?? ""}`;
      const swap = absentByKey.get(key)?.find((r) => !consumed.has(r.id)) ?? null;
      const closedMatch = swap
        ? null
        : (closedByKey.get(key)?.find((r) => !consumed.has(r.id)) ?? null);
      if (closedMatch) consumed.add(closedMatch.id); // one-to-one, like a live swap
      const prev = swap ?? closedMatch;
      let prevClosedAt = prev ? (prev.closed_at ?? prev.missing_since ?? nowIso) : null;
      if (swap) {
        consumed.add(swap.id);
        if (final) {
          out.closes.push(swap.id);
          out.stats.closed++;
          out.events.push({
            job: swap.ats_job_id,
            kind: "closed",
            at: prevClosedAt!,
            detail: null,
          });
        } // else: the last chunk closes it (it finds the repost link), so a failed crawl closes nothing
      }
      if (!prev) prevClosedAt = null;
      out.inserts.push({
        ...f,
        ats_job_id: job.id,
        posted_at: job.postedAt,
        first_seen_at: nowIso,
        repost_of_id: prev ? prev.id : null,
        baseline: baselineCrawl ? 1 : 0,
      });
      out.stats.opened++;
      out.openCount++;
      if (prev) {
        out.stats.reposted++;
        out.events.push({
          job: job.id,
          kind: "reposted",
          at: nowIso,
          detail: JSON.stringify({
            previous_id: prev.id,
            days_since_close: Math.floor((now.getTime() - Date.parse(prevClosedAt!)) / DAY_MS),
          }),
        });
      } else if (!baselineCrawl) {
        // Postings first seen on the first crawl were not seen opening: flagged baseline, no event.
        out.events.push({ job: job.id, kind: "opened", at: nowIso, detail: null });
      }
      continue;
    }

    // Known id.
    if (row.closed_at !== null) {
      out.reopens.push(row.id);
      out.stats.reopened++;
      out.openCount++;
      out.events.push({ job: job.id, kind: "reopened", at: nowIso, detail: null });
    } else {
      out.openCount++;
      if (row.missing_since !== null) out.clearMissing.push(row.id);
    }

    const res = resolve(job, row, detail, text);
    // Pay looked up for the first time is not an edit by the company.
    const enriching =
      !job.salary && payUnread(row, input.ats) && res.detailStatus !== row.detail_status;
    const statusChanged = res.detailStatus !== row.detail_status;
    if (res.hash === row.change_hash && !statusChanged) continue; // unchanged: no write, nothing normalized
    const next = buildFields(job, res, memo);
    const edit = editDetail(row, next, !enriching);
    if (enriching) out.stats.enriched++;
    if (edit && next.change_hash !== row.change_hash) {
      out.stats.edited++;
      out.events.push({ job: job.id, kind: "edited", at: nowIso, detail: edit });
    }
    out.updates.push({ ...next, id: row.id });
  }

  if (!final) return out;

  // Open postings that were not on the board this time (judged against the whole board, not this slice).
  for (const row of existing) {
    if (row.closed_at !== null || consumed.has(row.id)) continue;
    if (present.has(row.ats_job_id)) {
      // On the board but outside this slice (a chunked crawl): it was not processed, so only clear a miss.
      if (!fetchedIds.has(row.ats_job_id) && row.missing_since !== null) {
        out.clearMissing.push(row.id);
      }
      continue;
    }
    const misses = row.missing_since === null ? 1 : 2;
    if (swapped.has(row.id) || misses >= CRAWL.closeAfterMisses) {
      out.closes.push(row.id);
      out.stats.closed++;
      out.events.push({
        job: row.ats_job_id,
        kind: "closed",
        at: row.missing_since ?? nowIso,
        detail: null,
      });
    } else {
      out.markMissing.push(row.id);
      out.openCount++;
    }
  }
  if (input.allIds) {
    // The slice only counted its own postings: recount from the stored open rows and what this chunk changed.
    const open = existing.reduce((n, r) => n + (r.closed_at === null ? 1 : 0), 0);
    out.openCount = open + out.inserts.length + out.reopens.length - out.closes.length;
  }
  return out;
}
