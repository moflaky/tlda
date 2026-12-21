import type { FitEntry } from "@tlda/shared";

/**
 * "New since your last visit" (spec R9). Everything here runs in the browser. Nothing is sent to the server.
 *
 * The visit time is taken on load, not at the end of the visit. Page-exit events are not reliable on
 * phones. The previous visit time is kept in sessionStorage for the tab, so a reload marks the same
 * postings as the first load did.
 */

export const LAST_VISIT_KEY = "tlda.fit.lastVisit";
export const SESSION_SINCE_KEY = "tlda.fit.since";

/** The part of Storage this module uses. Tests pass a fake. */
export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Storage that never throws. Returns null when the storage is missing or blocked (private mode,
 * disabled cookies, sandboxed frames). Callers then mark nothing.
 */
export function keyValue(name: "localStorage" | "sessionStorage"): KeyValue | null {
  let store: Storage | null;
  try {
    store = globalThis[name] ?? null;
  } catch {
    return null;
  }
  if (!store) return null;
  const s = store;
  return {
    getItem(key) {
      try {
        return s.getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        s.setItem(key, value);
      } catch {
        // Quota or blocked write: the visit is not recorded, and nothing else changes.
      }
    },
  };
}

/** A stored time in ms, or null when there is none or it is not a number. */
export function parseSince(raw: string | null): number | null {
  if (raw === null || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Works out the "since" time for this visit and records the visit.
 *
 * Returns the previous visit in ms, or null on a first visit or when storage is missing. The first load
 * in a tab keeps that value in sessionStorage. A reload in the same tab reuses it. Then the last visit
 * is moved to `now`.
 */
export function startVisit(
  local: KeyValue | null,
  session: KeyValue | null,
  now: number,
): number | null {
  const kept = session?.getItem(SESSION_SINCE_KEY) ?? null;
  let since: number | null;
  if (kept !== null) {
    since = parseSince(kept);
  } else {
    since = parseSince(local?.getItem(LAST_VISIT_KEY) ?? null);
    session?.setItem(SESSION_SINCE_KEY, since === null ? "" : String(since));
  }
  local?.setItem(LAST_VISIT_KEY, String(now));
  return since;
}

/**
 * True when the posting was first seen after the last visit. Postings from a board's first crawl are
 * never new, because they were already open before anyone was tracking them. First visit (since null):
 * nothing is new.
 */
export function isNew(entry: Pick<FitEntry, "fs" | "fc">, since: number | null): boolean {
  if (since === null || entry.fc) return false;
  const seen = Date.parse(entry.fs);
  return !Number.isNaN(seen) && seen > since;
}

/** How many of these results are new. */
export function countNew(
  results: readonly { entry: Pick<FitEntry, "fs" | "fc"> }[],
  since: number | null,
): number {
  if (since === null) return 0;
  let n = 0;
  for (const r of results) if (isNew(r.entry, since)) n++;
  return n;
}
