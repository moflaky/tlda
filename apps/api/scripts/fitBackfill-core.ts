/**
 * Pure and injectable parts of the local stack-fit backfill (SF-10B); the CLI is `fitBackfill.ts`.
 * Description text comes from the same builders the Worker's tag rounds use (`src/crawl/ats.ts`), and the tag JSON
 * from the Worker's `skillsJson` (8,000-character cap), so a posting tagged here gets the tags the Worker would give.
 */
import { CRAWL, SKILLS_VERSION, type AtsProvider } from "@tlda/shared";
import { ashbyTagText, greenhouseTagText, leverTagText } from "../src/crawl/ats";
import { ROLE_SQL, skillsJson } from "../src/crawl/tag";

export interface PendingRow {
  id: number;
  ats_job_id: string;
  title: string;
  ats: AtsProvider;
  board_token: string;
}

export interface BoardGroup {
  ats: AtsProvider;
  token: string;
  rows: PendingRow[];
}

/** One page of pending postings (keyset on id): open, qualifying role, never tagged or tagged with an older version. */
export function pendingSql(afterId: number, limit: number): string {
  return `SELECT p.id, p.ats_job_id, p.title, c.ats, c.board_token FROM postings p
JOIN companies c ON c.id = p.company_id
WHERE p.closed_at IS NULL AND p.${ROLE_SQL}
  AND (p.skills_version IS NULL OR p.skills_version < ${SKILLS_VERSION}) AND p.id > ${Math.trunc(afterId)}
ORDER BY p.id LIMIT ${Math.trunc(limit)};`;
}

/** Group postings by board, in first-seen order. */
export function groupByBoard(rows: PendingRow[]): BoardGroup[] {
  const groups = new Map<string, BoardGroup>();
  for (const r of rows) {
    const key = `${r.ats}:${r.board_token}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { ats: r.ats, token: r.board_token, rows: [] }));
    g.rows.push(r);
  }
  return [...groups.values()];
}

const ROOTS: Record<AtsProvider, string> = {
  greenhouse: "https://boards-api.greenhouse.io",
  lever: "https://api.lever.co",
  ashby: "https://api.ashbyhq.com",
};

/** The one request that returns every posting of a board with its description. */
export function boardUrl(ats: AtsProvider, token: string): string {
  const t = encodeURIComponent(token);
  switch (ats) {
    case "greenhouse":
      return `${ROOTS.greenhouse}/v1/boards/${t}/jobs?content=true`;
    case "lever":
      return `${ROOTS.lever}/v0/postings/${t}?mode=json`;
    case "ashby":
      return `${ROOTS.ashby}/posting-api/job-board/${t}?includeCompensation=true`;
  }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const idOf = (v: unknown): string | null =>
  typeof v === "number" ? String(v) : typeof v === "string" && v.trim() ? v.trim() : null;

/** Description text per ats job id from one board response, built as the Worker builds it. */
export function textsFromBoard(ats: AtsProvider, body: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const items = Array.isArray(body)
    ? body
    : isObj(body) && Array.isArray(body.jobs)
      ? body.jobs
      : [];
  for (const j of items) {
    if (!isObj(j)) continue;
    const id = idOf(j.id);
    if (!id || out.has(id)) continue;
    if (ats === "greenhouse") {
      out.set(id, greenhouseTagText(typeof j.content === "string" ? j.content : ""));
    } else if (ats === "lever") out.set(id, leverTagText(j, CRAWL.tagTextChars));
    else if (j.isListed !== false) out.set(id, ashbyTagText(j));
  }
  return out;
}

/** SQL string literal: single quotes doubled. */
export const sqlString = (s: string): string => `'${s.replace(/'/g, "''")}'`;

/** The guarded write: a row the Worker (or an earlier run) already tagged at this version is never overwritten. */
export function updateStatement(id: number, skills: string, version = SKILLS_VERSION): string {
  if (!Number.isSafeInteger(id) || !Number.isSafeInteger(version)) {
    throw new Error("id and version must be integers");
  }
  return `UPDATE postings SET skills=${sqlString(skills)}, skills_version=${version} WHERE id=${id} AND (skills_version IS NULL OR skills_version < ${version});`;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export interface BackfillDeps {
  /** Fetch (already routed through FIT_FETCH_PROXY when set). */
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  sleep: (ms: number) => Promise<void>;
  concurrency?: number;
  retries?: number;
}

export interface BackfillResult {
  boards: number;
  fetched: number;
  tagged: number;
  untagged: number;
  failedBoards: number;
  statements: string[];
}

/** GET one board with back-off on 429/5xx and network errors. `null` = 404 or gave up. */
export async function getBoard(
  ats: AtsProvider,
  token: string,
  deps: BackfillDeps,
): Promise<unknown | null> {
  const retries = deps.retries ?? 4;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await deps.fetch(boardUrl(ats, token), {
        headers: { accept: "application/json", "user-agent": CRAWL.userAgent },
      });
      if (res.status === 404) return null;
      if (res.ok) return await res.json();
      if (res.status !== 429 && res.status < 500) return null;
      const wait = Number(res.headers.get("retry-after"));
      await deps.sleep(
        Number.isFinite(wait) && wait > 0 ? Math.min(wait, 60) * 1000 : 1000 * 2 ** attempt,
      );
    } catch {
      await deps.sleep(1000 * 2 ** attempt);
    }
  }
  return null;
}

/**
 * Fetch each board (one request, at most `concurrency` at a time), tag its pending postings and build the guarded
 * UPDATEs. No more than `maxRows` postings are tagged. A board that cannot be fetched leaves its postings pending.
 */
export async function runBackfill(
  groups: BoardGroup[],
  maxRows: number,
  deps: BackfillDeps,
): Promise<BackfillResult> {
  const res: BackfillResult = {
    boards: 0,
    fetched: 0,
    tagged: 0,
    untagged: 0,
    failedBoards: 0,
    statements: [],
  };
  let next = 0;
  const worker = async () => {
    while (next < groups.length && res.statements.length < maxRows) {
      const g = groups[next++]!;
      const body = await getBoard(g.ats, g.token, deps);
      if (body === null) {
        res.failedBoards++;
        continue;
      }
      res.boards++;
      const texts = textsFromBoard(g.ats, body);
      res.fetched += texts.size;
      for (const row of g.rows) {
        const text = texts.get(row.ats_job_id);
        if (text === undefined) res.untagged++;
        else if (res.statements.length < maxRows) {
          res.statements.push(updateStatement(row.id, skillsJson(text, row.title, g.token)));
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, deps.concurrency ?? 4) }, worker));
  res.tagged = res.statements.length;
  return res;
}
