import { CRAWL, type AtsProvider } from "@tlda/shared";
import { ashbyPay, greenhousePay, htmlToText, leverPay, textPay } from "./compensation";
import { boardUrl } from "./detect";
import type { Board, DetailResult, FetchCtx, FetchedJob, ListResult } from "./types";
import { NO_SALARY } from "./types";

const REAL_ROOTS: Record<AtsProvider, string> = {
  greenhouse: "https://boards-api.greenhouse.io",
  lever: "https://api.lever.co",
  ashby: "https://api.ashbyhq.com",
};

function root(board: Board, baseUrl?: string): string {
  return baseUrl ? `${baseUrl.replace(/\/+$/, "")}/${board.provider}` : REAL_ROOTS[board.provider];
}

/**
 * Public, read-only, no-auth list endpoints, each the lightest the vendor offers. With
 * ATS_BASE_URL_OVERRIDE the mock is addressed as `{override}/{provider}{same path as the real API}`.
 * Greenhouse: no `content=true`. Lever: `mode=json`. Ashby: `includeCompensation=true`.
 */
export function listEndpoint(board: Board, baseUrl?: string): string {
  const r = root(board, baseUrl);
  const t = encodeURIComponent(board.token);
  switch (board.provider) {
    case "greenhouse":
      return `${r}/v1/boards/${t}/jobs`;
    case "lever":
      return `${r}/v0/postings/${t}?mode=json`;
    case "ashby":
      return `${r}/posting-api/job-board/${t}?includeCompensation=true`;
  }
}

/** Greenhouse single-job endpoint; `pay_transparency=true` adds `pay_input_ranges`. */
export function detailEndpoint(token: string, jobId: string, baseUrl?: string): string {
  const r = root({ provider: "greenhouse", token }, baseUrl);
  return `${r}/v1/boards/${encodeURIComponent(token)}/jobs/${encodeURIComponent(jobId)}?pay_transparency=true`;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const idOf = (v: unknown): string | null => (typeof v === "number" ? String(v) : str(v));
const isoOf = (v: unknown): string | null => {
  const d = typeof v === "number" ? new Date(v) : typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
};

function parseGreenhouse(body: unknown, board: Board): FetchedJob[] | null {
  if (!isObj(body) || !Array.isArray(body.jobs)) return null;
  const out: FetchedJob[] = [];
  for (const j of body.jobs) {
    if (!isObj(j)) continue;
    const id = idOf(j.id);
    const title = str(j.title);
    if (!id || !title) continue;
    out.push({
      id,
      title,
      department: null, // departments only come with content=true, which we do not fetch
      locationRaw: isObj(j.location) ? str(j.location.name) : null,
      employmentType: null,
      url: str(j.absolute_url) ?? `${boardUrl(board)}/jobs/${id}`,
      postedAt: isoOf(j.first_published),
      remoteHint: null,
      salary: undefined,
      salaryText: null,
    });
  }
  return out;
}

function parseLever(body: unknown, board: Board): FetchedJob[] | null {
  if (!Array.isArray(body)) return null;
  const out: FetchedJob[] = [];
  for (const j of body) {
    if (!isObj(j)) continue;
    const id = idOf(j.id);
    const title = str(j.text);
    if (!id || !title) continue;
    const cats = isObj(j.categories) ? j.categories : {};
    const all = Array.isArray(cats.allLocations)
      ? cats.allLocations.filter((l): l is string => typeof l === "string")
      : [];
    const structured = leverPay(j.salaryRange);
    const text = structured
      ? ""
      : [j.salaryDescriptionPlain, j.descriptionPlain, j.additionalPlain]
          .filter((t): t is string => typeof t === "string")
          .join("\n");
    out.push({
      id,
      title,
      department: str(cats.department) ?? str(cats.team),
      locationRaw: str(cats.location) ?? (all.length ? all.join("; ") : null),
      employmentType: str(cats.commitment),
      url: str(j.hostedUrl) ?? `${boardUrl(board)}/${id}`,
      postedAt: isoOf(j.createdAt),
      remoteHint: j.workplaceType === "remote" ? true : null,
      salary: structured,
      salaryText: text || null,
    });
  }
  return out;
}

function parseAshby(body: unknown, board: Board): FetchedJob[] | null {
  if (!isObj(body) || !Array.isArray(body.jobs)) return null;
  const out: FetchedJob[] = [];
  for (const j of body.jobs) {
    if (!isObj(j) || j.isListed === false) continue; // unlisted = not on the public board
    const id = idOf(j.id);
    const title = str(j.title);
    if (!id || !title) continue;
    out.push({
      id,
      title,
      department: str(j.department) ?? str(j.team),
      locationRaw: str(j.location),
      employmentType: str(j.employmentType),
      url: str(j.jobUrl) ?? `${boardUrl(board)}/${id}`,
      postedAt: isoOf(j.publishedAt),
      remoteHint: j.workplaceType === "Remote" ? true : null,
      salary: ashbyPay(j.compensation),
      salaryText: null,
    });
  }
  return out;
}

const PARSERS: Record<AtsProvider, (body: unknown, board: Board) => FetchedJob[] | null> = {
  greenhouse: parseGreenhouse,
  lever: parseLever,
  ashby: parseAshby,
};

const headers = { accept: "application/json", "user-agent": CRAWL.userAgent };
const retryable = (status: number) => status === 429 || status >= 500;

/** One list call for one board. Never throws: failures become `{ status: "error" }`. */
export async function fetchBoardList(board: Board, ctx: FetchCtx): Promise<ListResult> {
  const max = ctx.maxBytes ?? CRAWL.maxBoardBytes;
  try {
    const init: RequestInit = { headers };
    const signal = ctx.signal?.();
    if (signal) init.signal = signal;
    const res = await ctx.fetch(listEndpoint(board, ctx.baseUrl), init);
    if (res.status === 404) return { status: "missing" };
    if (!res.ok)
      return { status: "error", retryable: retryable(res.status), httpStatus: res.status };
    // A declared length far over the cap is too large without reading it (compressed length is smaller).
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > max * 4) {
      await res.body?.cancel();
      return { status: "too_large", bytes: declared };
    }
    const text = await res.text();
    if (text.length > max) return { status: "too_large", bytes: text.length };
    const t0 = performance.now();
    const jobs = PARSERS[board.provider](JSON.parse(text), board);
    const parseMs = performance.now() - t0;
    if (!jobs) return { status: "error", retryable: false, httpStatus: res.status };
    if (jobs.length > (ctx.maxJobs ?? CRAWL.maxBoardJobs)) {
      return { status: "too_large", bytes: text.length };
    }
    return { status: "ok", jobs, bytes: text.length, parseMs };
  } catch {
    return { status: "error", retryable: true, httpStatus: null }; // timeout, network, bad JSON
  }
}

/** Greenhouse single-job fetch for pay. The description is read in memory and never stored. */
export async function fetchGreenhouseDetail(
  token: string,
  jobId: string,
  ctx: FetchCtx,
): Promise<DetailResult> {
  try {
    const init: RequestInit = { headers };
    const signal = ctx.signal?.();
    if (signal) init.signal = signal;
    const res = await ctx.fetch(detailEndpoint(token, jobId, ctx.baseUrl), init);
    if (res.status === 404) return { status: "gone" };
    if (!res.ok) return { status: "error", retryable: retryable(res.status) };
    const body: unknown = await res.json();
    if (!isObj(body)) return { status: "error", retryable: false };
    const structured = greenhousePay(body.pay_input_ranges);
    if (structured) return { status: "ok", salary: structured };
    const content = typeof body.content === "string" ? body.content : "";
    return { status: "ok", salary: content ? textPay(htmlToText(content)) : NO_SALARY };
  } catch {
    return { status: "error", retryable: true };
  }
}
