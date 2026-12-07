import type { AtsProvider } from "@tlda/shared";
import { boardUrl } from "./detect";
import type { Board, BoardFetchResult, BoardJob, FetchCtx } from "./types";

const REAL_ROOTS: Record<AtsProvider, string> = {
  greenhouse: "https://boards-api.greenhouse.io",
  lever: "https://api.lever.co",
  ashby: "https://api.ashbyhq.com",
};

/**
 * Public, read-only, no-auth list endpoints (SPEC §4.2). With ATS_BASE_URL_OVERRIDE the mock is
 * addressed as `{override}/{provider}{same path as the real API}` so one mock serves all three.
 */
export function listEndpoint(board: Board, baseUrl?: string): string {
  const root = baseUrl
    ? `${baseUrl.replace(/\/+$/, "")}/${board.provider}`
    : REAL_ROOTS[board.provider];
  const t = encodeURIComponent(board.token);
  switch (board.provider) {
    case "greenhouse":
      return `${root}/v1/boards/${t}/jobs`;
    case "lever":
      return `${root}/v0/postings/${t}?mode=json`;
    case "ashby":
      return `${root}/posting-api/job-board/${t}`;
  }
}

/** Public boards can be large (Lever ~6 MB with descriptions); refuse anything absurd before parsing. */
const MAX_BODY_CHARS = 25_000_000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const idOf = (v: unknown): string | null => (typeof v === "number" ? String(v) : str(v));

function parseGreenhouse(body: unknown, board: Board): BoardJob[] | null {
  if (!isObj(body) || !Array.isArray(body.jobs)) return null;
  const out: BoardJob[] = [];
  for (const j of body.jobs) {
    if (!isObj(j)) continue;
    const id = idOf(j.id);
    const title = str(j.title);
    if (!id || !title) continue;
    out.push({
      id,
      title,
      location: isObj(j.location) ? str(j.location.name) : null,
      url: str(j.absolute_url) ?? `${boardUrl(board)}/jobs/${id}`,
    });
  }
  return out;
}

function parseLever(body: unknown, board: Board): BoardJob[] | null {
  if (!Array.isArray(body)) return null;
  const out: BoardJob[] = [];
  for (const j of body) {
    if (!isObj(j)) continue;
    const id = idOf(j.id);
    const title = str(j.text);
    if (!id || !title) continue;
    const cats = isObj(j.categories) ? j.categories : {};
    const all = Array.isArray(cats.allLocations)
      ? cats.allLocations.filter((l) => typeof l === "string")
      : [];
    out.push({
      id,
      title,
      location: str(cats.location) ?? (all.length ? all.join("; ") : null),
      url: str(j.hostedUrl) ?? `${boardUrl(board)}/${id}`,
    });
  }
  return out;
}

function parseAshby(body: unknown, board: Board): BoardJob[] | null {
  if (!isObj(body) || !Array.isArray(body.jobs)) return null;
  const out: BoardJob[] = [];
  for (const j of body.jobs) {
    if (!isObj(j) || j.isListed === false) continue; // unlisted = not on the public board
    const id = idOf(j.id);
    const title = str(j.title);
    if (!id || !title) continue;
    out.push({
      id,
      title,
      location: str(j.location),
      url: str(j.jobUrl) ?? `${boardUrl(board)}/${id}`,
    });
  }
  return out;
}

const PARSERS: Record<AtsProvider, (body: unknown, board: Board) => BoardJob[] | null> = {
  greenhouse: parseGreenhouse,
  lever: parseLever,
  ashby: parseAshby,
};

/** One list call for one board. Never throws: timeouts and failures become `{ status: "error" }`. */
export async function fetchBoard(board: Board, ctx: FetchCtx): Promise<BoardFetchResult> {
  try {
    const init: RequestInit = { headers: { accept: "application/json" } };
    const signal = ctx.signal?.();
    if (signal) init.signal = signal;
    const res = await ctx.fetch(listEndpoint(board, ctx.baseUrl), init);
    if (res.status === 404) return { status: "missing" };
    if (!res.ok) return { status: "error" };
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > MAX_BODY_CHARS) return { status: "error" };
    const text = await res.text();
    if (text.length > MAX_BODY_CHARS) return { status: "error" };
    const jobs = PARSERS[board.provider](JSON.parse(text), board);
    return jobs ? { status: "ok", jobs } : { status: "error" };
  } catch {
    return { status: "error" };
  }
}
