import { CAREERS_CHECK, type AtsProvider } from "@tlda/shared";
import type { Env } from "../env";
import { normalizeCompany } from "../jobs/normalize";
import { fetchBoard } from "./clients";
import { detectAts, isUnsupportedAts } from "./detect";
import type { Board, BoardJob, CareersJob, FetchCtx } from "./types";

export type Resolution =
  /** The decoded page is itself the ATS posting: open by definition, no fetch needed. */
  | { kind: "page"; board: Board; jobId: string }
  /** A board to list; jobId is exact when an apply URL revealed it. */
  | { kind: "board"; board: Board; jobId: string | null; listed?: BoardJob[] }
  | { kind: "none" }
  /** A guess fetch timed out or failed: don't cache, report pending. */
  | { kind: "error" };

const PROVIDER_ORDER: readonly AtsProvider[] = ["greenhouse", "lever", "ashby"];
const DAY_MS = 86_400_000;

/** "Acme Logistics" -> ["acmelogistics", "acme-logistics"], capped at maxSlugGuesses. */
export function slugGuesses(companyKey: string): string[] {
  const words = companyKey.split(" ").filter(Boolean);
  if (words.length === 0) return [];
  const slugs = [...new Set([words.join(""), words.join("-")])];
  return slugs.slice(0, CAREERS_CHECK.maxSlugGuesses);
}

interface CompanyBoardRow {
  provider: string | null;
  board_token: string | null;
  status: string;
}

async function readCache(env: Env, companyKey: string, at: Date): Promise<Board | "none" | null> {
  const row = await env.DB.prepare(
    "SELECT provider, board_token, status FROM company_boards WHERE company_key = ? AND expires_at > ?",
  )
    .bind(companyKey, at.toISOString())
    .first<CompanyBoardRow>();
  if (!row) return null;
  if (row.status === "found" && row.provider && row.board_token) {
    return { provider: row.provider as AtsProvider, token: row.board_token };
  }
  return "none";
}

/** Caches a positive (board) or negative (null) result for noBoardTtlDays. */
export async function cacheCompanyBoard(
  env: Env,
  companyKey: string,
  board: Board | null,
  at: Date,
): Promise<void> {
  const expires = new Date(at.getTime() + CAREERS_CHECK.noBoardTtlDays * DAY_MS);
  await env.DB.prepare(
    `INSERT INTO company_boards (company_key, provider, board_token, status, resolved_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(company_key) DO UPDATE SET provider = excluded.provider,
       board_token = excluded.board_token, status = excluded.status,
       resolved_at = excluded.resolved_at, expires_at = excluded.expires_at`,
  )
    .bind(
      companyKey,
      board?.provider ?? null,
      board?.token ?? null,
      board ? "found" : "none",
      at.toISOString(),
      expires.toISOString(),
    )
    .run();
}

/** Forget a cached board (e.g. its token 404s) so the next decode re-resolves it. */
export async function invalidateCompanyBoard(env: Env, companyKey: string): Promise<void> {
  if (!companyKey) return;
  await env.DB.prepare("DELETE FROM company_boards WHERE company_key = ?").bind(companyKey).run();
}

/** Cache (positive or negative), then <= maxSlugGuesses guesses per provider; first hit wins. */
export async function resolveBoardByCompany(
  env: Env,
  companyKey: string,
  ctx: FetchCtx,
  at: Date,
): Promise<
  { kind: "board"; board: Board; listed?: BoardJob[] } | { kind: "none" } | { kind: "error" }
> {
  const cached = await readCache(env, companyKey, at);
  if (cached === "none") return { kind: "none" };
  if (cached) return { kind: "board", board: cached };

  for (const provider of PROVIDER_ORDER) {
    for (const token of slugGuesses(companyKey)) {
      const board: Board = { provider, token };
      const res = await fetchBoard(board, ctx);
      if (res.status === "ok") {
        await cacheCompanyBoard(env, companyKey, board, at);
        return { kind: "board", board, listed: res.jobs };
      }
      if (res.status === "error") return { kind: "error" };
    }
  }
  await cacheCompanyBoard(env, companyKey, null, at);
  return { kind: "none" };
}

/** SPEC §4.2 resolution order. */
export async function resolveBoard(
  env: Env,
  job: CareersJob,
  ctx: FetchCtx,
  at: Date,
): Promise<Resolution> {
  const companyKey = job.company ? normalizeCompany(job.company) : "";
  const remember = (board: Board) =>
    companyKey ? cacheCompanyBoard(env, companyKey, board, at) : Promise.resolve();

  // 1. The page is the ATS.
  const page =
    job.source === "greenhouse" || job.source === "lever" || job.source === "ashby"
      ? detectAts(job.url)
      : null;
  if (page?.jobId) {
    await remember(page.board);
    return { kind: "page", board: page.board, jobId: page.jobId };
  }
  // 2. The apply link points at a supported ATS.
  const apply = job.meta?.applyUrl ? detectAts(job.meta.applyUrl) : null;
  const hint = apply ?? page;
  if (hint) {
    await remember(hint.board);
    return { kind: "board", board: hint.board, jobId: hint.jobId };
  }
  if (isUnsupportedAts(job.url, job.source) || !companyKey) return { kind: "none" };
  // 3 + 4. Cache, then slug guesses.
  const byCompany = await resolveBoardByCompany(env, companyKey, ctx, at);
  return byCompany.kind === "board" ? { ...byCompany, jobId: null } : byCompany;
}
