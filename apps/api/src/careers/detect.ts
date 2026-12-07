import type { AtsProvider } from "@tlda/shared";
import type { Board } from "./types";

export interface AtsRef {
  board: Board;
  /** The ATS's own job id when the URL points at one posting. */
  jobId: string | null;
}

const GREENHOUSE_HOSTS = new Set([
  "boards.greenhouse.io",
  "job-boards.greenhouse.io",
  "job-boards.eu.greenhouse.io",
]);
const LEVER_HOSTS = new Set(["jobs.lever.co", "jobs.eu.lever.co"]);
const ASHBY_HOSTS = new Set(["jobs.ashbyhq.com"]);
const ID = /^[A-Za-z0-9-]{4,}$/;

/** SPEC §4.2 URL patterns. Returns null for anything that isn't a supported ATS page. */
export function detectAts(rawUrl: string): AtsRef | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const seg = url.pathname.split("/").filter(Boolean);

  if (GREENHOUSE_HOSTS.has(host)) {
    if (seg[0] === "embed") {
      const token = url.searchParams.get("for");
      const id = url.searchParams.get("token");
      return token
        ? { board: { provider: "greenhouse", token }, jobId: id && /^\d+$/.test(id) ? id : null }
        : null;
    }
    const token = seg[0];
    if (!token) return null;
    const id = seg[1] === "jobs" && seg[2] && /^\d+$/.test(seg[2]) ? seg[2] : null;
    return { board: { provider: "greenhouse", token }, jobId: id };
  }
  if (LEVER_HOSTS.has(host) || ASHBY_HOSTS.has(host)) {
    const token = seg[0];
    if (!token) return null;
    const provider: AtsProvider = ASHBY_HOSTS.has(host) ? "ashby" : "lever";
    const id = seg[1] && ID.test(seg[1]) ? seg[1] : null;
    return { board: { provider, token }, jobId: id };
  }
  return null;
}

/** Public careers page for a board; stored in careers_checks.board_url and parsed back by detectAts. */
export function boardUrl(board: Board): string {
  const t = encodeURIComponent(board.token);
  switch (board.provider) {
    case "greenhouse":
      return `https://boards.greenhouse.io/${t}`;
    case "lever":
      return `https://jobs.lever.co/${t}`;
    case "ashby":
      return `https://jobs.ashbyhq.com/${t}`;
  }
}

/** True for pages we know we can't check (Workday): no board lookup, no guesses. */
export function isUnsupportedAts(url: string, source: string): boolean {
  if (source === "workday") return true;
  try {
    return /(^|\.)myworkdayjobs\.com$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}
