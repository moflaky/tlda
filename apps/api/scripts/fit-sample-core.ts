/**
 * Pure parts of `fit-sample.ts` (no node imports, so the tests can typecheck and run it offline):
 * stratified planning, per-provider detail fetches, HTML stripping, back-off. Network and disk are injected.
 */
import { CRAWL, type AtsProvider } from "@tlda/shared";
import { htmlToText } from "../src/crawl/compensation";

export const ROLES = ["software", "data", "ml_ai", "infra", "security", "mobile"] as const;
export const PROVIDERS: AtsProvider[] = ["greenhouse", "lever", "ashby"];
export const TUNE_COUNT = 30;
export const HOLDOUT_COUNT = 100;
export const MAX_CONCURRENCY = 4;
export const MIN_TEXT_CHARS = 200;

/** One open posting from the read-only query. `id` is the tl;da postings.id. */
export interface Candidate {
  id: number;
  provider: AtsProvider;
  token: string;
  jobId: string;
  role: string;
  title: string;
}
export type SetName = "tune" | "holdout";
export interface Slot {
  set: SetName;
  stratum: string;
  candidate: Candidate;
}
export interface SampleFile {
  id: number;
  provider: AtsProvider;
  title: string;
  text: string;
}
export interface Plan {
  slots: Slot[];
  /** Unused candidates per stratum, in draw order: replacements for postings that fail to fetch. */
  reserve: Map<string, Candidate[]>;
}

export const stratumOf = (c: Pick<Candidate, "provider" | "role">) => `${c.provider}|${c.role}`;

/** Small seeded generator so a plan can be reproduced from the same candidates and seed. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Round-robin over the provider x role strata (so each stratum gets within one of the others, and an
 * exhausted stratum just drops out), then split the draws into tune and holdout evenly (Bresenham), so both
 * sets spread across providers and roles. Random within a stratum.
 */
export function planSample(
  candidates: Candidate[],
  seed: number,
  tune = TUNE_COUNT,
  holdout = HOLDOUT_COUNT,
): Plan {
  const rand = mulberry32(seed);
  const total = tune + holdout;
  const strata = new Map<string, Candidate[]>();
  const seen = new Set<number>();
  for (const c of candidates) {
    if (
      seen.has(c.id) ||
      !PROVIDERS.includes(c.provider) ||
      !(ROLES as readonly string[]).includes(c.role)
    )
      continue;
    seen.add(c.id);
    const k = stratumOf(c);
    strata.set(k, [...(strata.get(k) ?? []), c]);
  }
  for (const list of strata.values()) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [list[i], list[j]] = [list[j]!, list[i]!];
    }
  }
  const keys = [...strata.keys()].sort();
  const drawn: { stratum: string; candidate: Candidate }[] = [];
  while (drawn.length < total) {
    let any = false;
    for (const k of keys) {
      const next = strata.get(k)!.shift();
      if (!next) continue;
      any = true;
      drawn.push({ stratum: k, candidate: next });
      if (drawn.length === total) break;
    }
    if (!any) break;
  }
  const slots: Slot[] = drawn.map((d, i) => ({
    ...d,
    set: Math.floor(((i + 1) * tune) / total) > Math.floor((i * tune) / total) ? "tune" : "holdout",
  }));
  return { slots, reserve: strata };
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export interface FetchDeps {
  fetch: Fetch;
  sleep: (ms: number) => Promise<void>;
  /** ATS_BASE_URL_OVERRIDE style root for mocks; unset = the real vendor hosts. */
  baseUrl?: string;
  maxAttempts?: number;
}

const ROOTS: Record<AtsProvider, string> = {
  greenhouse: "https://boards-api.greenhouse.io",
  lever: "https://api.lever.co",
  ashby: "https://api.ashbyhq.com",
};
const root = (p: AtsProvider, baseUrl?: string) =>
  baseUrl ? `${baseUrl.replace(/\/+$/, "")}/${p}` : ROOTS[p];

export function endpointFor(c: Candidate, baseUrl?: string): string {
  const r = root(c.provider, baseUrl);
  const t = encodeURIComponent(c.token);
  switch (c.provider) {
    case "greenhouse":
      return `${r}/v1/boards/${t}/jobs/${encodeURIComponent(c.jobId)}`;
    case "lever":
      return `${r}/v0/postings/${t}/${encodeURIComponent(c.jobId)}`;
    case "ashby": // no single-job endpoint: the public board list carries the descriptions
      return `${r}/posting-api/job-board/${t}`;
  }
}

export class FetchError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}

const retryable = (status: number | null) => status === null || status === 429 || status >= 500;

/** GET JSON; 429 / 5xx / network errors back off (Retry-After honoured) and retry, others fail at once. */
export async function getJson(url: string, deps: FetchDeps): Promise<unknown> {
  const max = deps.maxAttempts ?? 4;
  let last = new FetchError("no attempt made", null);
  let delay = 0;
  for (let attempt = 0; attempt < max; attempt++) {
    if (attempt > 0) await deps.sleep(delay || 1000 * 2 ** (attempt - 1));
    delay = 0;
    try {
      const res = await deps.fetch(url, {
        headers: { accept: "application/json", "user-agent": CRAWL.userAgent },
        signal: AbortSignal.timeout(CRAWL.fetchTimeoutMs),
      });
      if (res.ok) return await res.json();
      const ra = Number(res.headers.get("retry-after"));
      if (Number.isFinite(ra) && ra > 0) delay = Math.min(ra, 60) * 1000;
      last = new FetchError(`HTTP ${res.status}`, res.status);
    } catch {
      last = new FetchError("network error, timeout or bad JSON", null);
    }
    if (!retryable(last.status)) break;
  }
  throw last;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const s = (v: unknown): string => (typeof v === "string" ? v : "");

/** Strip HTML to plain text; blank-line runs collapsed. Headings stay as their own lines. */
export const stripHtml = (html: string): string => htmlToText(html).replace(/\n{3,}/g, "\n\n");

/** Lever: description + each list (heading, then items) + closing, as plain text. */
export function leverText(body: Obj): string {
  const parts = [s(body.descriptionPlain) || stripHtml(s(body.description))];
  if (Array.isArray(body.lists)) {
    for (const l of body.lists) {
      if (!isObj(l)) continue;
      parts.push(`${s(l.text)}\n${stripHtml(s(l.content))}`.trim());
    }
  }
  parts.push(s(body.additionalPlain) || stripHtml(s(body.additional)));
  return parts.filter(Boolean).join("\n\n");
}

/** Ashby board bodies are shared by every posting of the board in one run. */
export type BoardCache = Map<string, Promise<unknown>>;

export async function fetchPosting(
  c: Candidate,
  deps: FetchDeps,
  boards: BoardCache = new Map(),
): Promise<SampleFile> {
  const url = endpointFor(c, deps.baseUrl);
  let title = c.title;
  let text: string;
  if (c.provider === "ashby") {
    let p = boards.get(url);
    if (!p) boards.set(url, (p = getJson(url, deps)));
    const body = await p;
    const jobs = isObj(body) && Array.isArray(body.jobs) ? body.jobs : [];
    const job = jobs.find((j) => isObj(j) && s(j.id) === c.jobId);
    if (!isObj(job)) throw new FetchError("posting not on the board any more", 404);
    title = s(job.title) || title;
    text = s(job.descriptionPlain) || stripHtml(s(job.descriptionHtml));
  } else {
    const body = await getJson(url, deps);
    if (!isObj(body)) throw new FetchError("unexpected body", null);
    if (c.provider === "greenhouse") {
      title = s(body.title) || title;
      text = stripHtml(s(body.content));
    } else {
      title = s(body.text) || title;
      text = leverText(body);
    }
  }
  text = text.trim();
  if (text.length < MIN_TEXT_CHARS) throw new FetchError("description empty or too short", null);
  return { id: c.id, provider: c.provider, title, text };
}

export interface Failure {
  id: number;
  stratum: string;
  reason: string;
}
export interface RunResult {
  done: { set: SetName; file: SampleFile; stratum: string }[];
  failures: Failure[];
  unfilled: number;
}

/**
 * Fill every slot, at most `concurrency` at a time. A posting that fails is replaced by the next reserve of
 * its stratum; each failure is recorded.
 */
export async function runSample(
  plan: Plan,
  deps: FetchDeps,
  save: (set: SetName, file: SampleFile) => void,
  concurrency = MAX_CONCURRENCY,
): Promise<RunResult> {
  const boards: BoardCache = new Map();
  const result: RunResult = { done: [], failures: [], unfilled: 0 };
  const queue = [...plan.slots];
  const worker = async () => {
    for (let slot = queue.shift(); slot; slot = queue.shift()) {
      let cand: Candidate | undefined = slot.candidate;
      let ok = false;
      while (cand) {
        try {
          const file = await fetchPosting(cand, deps, boards);
          save(slot.set, file);
          result.done.push({ set: slot.set, file, stratum: slot.stratum });
          ok = true;
          break;
        } catch (e) {
          result.failures.push({
            id: cand.id,
            stratum: slot.stratum,
            reason: e instanceof Error ? e.message : String(e),
          });
          cand = plan.reserve.get(slot.stratum)?.shift();
        }
      }
      if (!ok) result.unfilled++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) || 1 }, worker));
  return result;
}
