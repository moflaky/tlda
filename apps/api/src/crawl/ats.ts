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

/** Lever keeps bulleted sections ("Compensation: ...") apart from the description, as HTML. */
const LIST_CURRENCY = /[$€£]|&(?:euro|pound|#36);|\b(?:USD|CAD|GBP|EUR|AUD|NZD|CHF)\b/;
/** At most this many sections of at most this many characters: bounds the work for one posting. */
const LIST_MAX = 3;
const LIST_CHARS = 20_000;
function leverLists(lists: unknown): string[] {
  if (!Array.isArray(lists)) return [];
  const out: string[] = [];
  for (const l of lists) {
    const html = isObj(l) ? str(l.content) : null;
    if (html && LIST_CURRENCY.test(html)) out.push(html.slice(0, LIST_CHARS));
    if (out.length === LIST_MAX) break;
  }
  return out;
}

/**
 * Lever's description for tagging: the plain description, then every list section ("Requirements" heading and its
 * bullets, converted from HTML) and the closing text. Built only when a tag round asks, and it stops at `cap`.
 */
export function leverTagText(j: Obj, cap: number): string {
  const parts: string[] = [];
  let n = 0;
  const add = (t: string | null) => {
    if (t && n < cap) {
      parts.push(t);
      n += t.length + 1;
    }
  };
  add(str(j.descriptionPlain));
  if (Array.isArray(j.lists)) {
    for (const l of j.lists.slice(0, 30)) {
      if (!isObj(l)) continue;
      const body = str(l.content);
      const heading = str(l.text);
      const text = body ? htmlToText(body.slice(0, LIST_CHARS)) : "";
      if (text) add(heading ? `${heading}:\n${text}` : text);
    }
  }
  add(str(j.additionalPlain));
  return parts.join("\n");
}

/** Greenhouse's description for tagging: the (entity-escaped) HTML `content`, as text. The Worker and the local backfill both use this. */
export function greenhouseTagText(html: string): string {
  return htmlToText(html.slice(0, 60_000));
}

/** Ashby's description for tagging: the plain-text description. */
export function ashbyTagText(j: Obj): string {
  return str(j.descriptionPlain) ?? "";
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
      tagText: () => leverTagText(j, CRAWL.tagTextChars),
      ...(structured ? {} : { salaryHtml: leverLists(j.lists) }),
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
    const structured = ashbyPay(j.compensation);
    out.push({
      id,
      title,
      department: str(j.department) ?? str(j.team),
      locationRaw: str(j.location),
      employmentType: str(j.employmentType),
      url: str(j.jobUrl) ?? `${boardUrl(board)}/${id}`,
      postedAt: isoOf(j.publishedAt),
      remoteHint: j.workplaceType === "Remote" ? true : null,
      salary: structured,
      // Many boards leave the pay field empty and write the range in the description.
      salaryText: structured ? null : str(j.descriptionPlain),
      tagText: () => ashbyTagText(j),
    });
  }
  return out;
}

/**
 * The raw list entries of a body, the ATS id of one (null = not a usable posting: no id, no title, or not
 * listed), and how to wrap a slice of entries so the provider's parser accepts it.
 */
const SHAPES: Record<
  AtsProvider,
  {
    items: (body: unknown) => unknown[] | null;
    key: (item: unknown) => string | null;
    wrap: (items: unknown[]) => unknown;
  }
> = {
  greenhouse: {
    items: (b) => (isObj(b) && Array.isArray(b.jobs) ? b.jobs : null),
    key: (j) => (isObj(j) && str(j.title) ? idOf(j.id) : null),
    wrap: (jobs) => ({ jobs }),
  },
  lever: {
    items: (b) => (Array.isArray(b) ? b : null),
    key: (j) => (isObj(j) && str(j.text) ? idOf(j.id) : null),
    wrap: (items) => items,
  },
  ashby: {
    items: (b) => (isObj(b) && Array.isArray(b.jobs) ? b.jobs : null),
    key: (j) => (isObj(j) && j.isListed !== false && str(j.title) ? idOf(j.id) : null),
    wrap: (jobs) => ({ jobs }),
  },
};

const PARSERS: Record<AtsProvider, (body: unknown, board: Board) => FetchedJob[] | null> = {
  greenhouse: parseGreenhouse,
  lever: parseLever,
  ashby: parseAshby,
};

/** The byte guard for a provider: Greenhouse lists parse about 4x slower per MB than Lever and Ashby. */
const byteCap = (provider: AtsProvider): number =>
  provider === "greenhouse" ? CRAWL.maxBoardBytesGreenhouse : CRAWL.maxBoardBytes;

const headers = { accept: "application/json", "user-agent": CRAWL.userAgent };
const retryable = (status: number) => status === 429 || status >= 500;

/**
 * One list call for one board. Never throws: failures become `{ status: "error" }`.
 *
 * The whole list is parsed every time, but only one chunk is normalized: the ids are put in string order and the
 * chunk is the next `chunkJobs` of them after `chunk.after` (a cursor on the id, not an offset, so postings that
 * appear or vanish between two chunks' fetches shift nothing). `allIds` is the complete sorted id set of THIS
 * fetch, which is what closures are computed from, and `next` is the cursor for the following chunk (null on the
 * last one). A board of at most `chunkJobs` postings is one chunk, in the vendor's own order.
 */
export async function fetchBoardList(
  board: Board,
  ctx: FetchCtx,
  chunk: { after?: string | undefined } = {},
): Promise<ListResult> {
  const max = ctx.maxBytes ?? byteCap(board.provider);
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
    const shape = SHAPES[board.provider];
    const items = shape.items(JSON.parse(text));
    if (!items) return { status: "error", retryable: false, httpStatus: res.status };
    if (items.length > (ctx.maxJobs ?? CRAWL.maxBoardJobs)) {
      return { status: "too_large", bytes: text.length };
    }
    const size = ctx.chunkJobs ?? CRAWL.chunkJobs;
    // Unique usable ids with their entry, first one wins (the diff does the same).
    const seen = new Map<string, unknown>();
    for (const it of items) {
      const k = shape.key(it);
      if (k !== null && !seen.has(k)) seen.set(k, it);
    }
    const ids = [...seen.keys()];
    const single = ids.length <= size && chunk.after === undefined;
    let next: string | null = null;
    let slice: unknown[];
    if (single) {
      slice = ids.map((k) => seen.get(k));
      ids.sort(); // allIds is always sorted; the slice keeps the vendor's order
    } else {
      ids.sort(); // default sort compares UTF-16 code units: stable and the same in every invocation
      const after = chunk.after;
      const rest = after === undefined ? ids : ids.filter((k) => k > after);
      const part = rest.slice(0, size);
      next = rest.length > size ? part[part.length - 1]! : null;
      slice = part.map((k) => seen.get(k));
    }
    const jobs = PARSERS[board.provider](shape.wrap(slice), board);
    const parseMs = performance.now() - t0;
    if (!jobs) return { status: "error", retryable: false, httpStatus: res.status };
    return { status: "ok", jobs, allIds: ids, next, bytes: text.length, parseMs };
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

export type ContentResult =
  { status: "ok"; html: string } | { status: "gone" } | { status: "error"; retryable: boolean };

/** Greenhouse single-job fetch for tagging: the description HTML, read in memory and never stored. */
export async function fetchGreenhouseContent(
  token: string,
  jobId: string,
  ctx: FetchCtx,
): Promise<ContentResult> {
  try {
    const init: RequestInit = { headers };
    const signal = ctx.signal?.();
    if (signal) init.signal = signal;
    const res = await ctx.fetch(detailEndpoint(token, jobId, ctx.baseUrl), init);
    if (res.status === 404) return { status: "gone" };
    if (!res.ok) return { status: "error", retryable: retryable(res.status) };
    const body: unknown = await res.json();
    if (!isObj(body)) return { status: "error", retryable: false };
    return { status: "ok", html: typeof body.content === "string" ? body.content : "" };
  } catch {
    return { status: "error", retryable: true };
  }
}
