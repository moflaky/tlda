import { useCallback, useEffect, useRef, useState } from "react";
// Type-only: the zod schemas must not reach the bundle.
import type { CompanyPostingsPage } from "@tlda/shared";

export type FailureKind = "not_found" | "offline" | "limited" | "failed";
export interface Failure {
  kind: FailureKind;
  message: string;
}

export class ApiFailure extends Error {
  constructor(readonly failure: Failure) {
    super(failure.message);
  }
}

/** Successful responses, kept for the life of the tab. Failures are never stored. */
const cache = new Map<string, unknown>();

export function clearApiCache(): void {
  cache.clear();
}

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

export function toFailure(err: unknown): Failure {
  if (err instanceof ApiFailure) return err.failure;
  return isOffline()
    ? { kind: "offline", message: "You look offline. Check your connection and try again." }
    : { kind: "failed", message: "We could not load this. Try again." };
}

/** GET a `/v1` path. Resolves with the parsed body or rejects with an ApiFailure. */
export async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  if (cache.has(path)) return cache.get(path) as T;
  let res: Response;
  try {
    res = await fetch(path, { signal, headers: { accept: "application/json" } });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new ApiFailure(toFailure(err));
  }
  if (res.status === 404) {
    throw new ApiFailure({ kind: "not_found", message: "We could not find that." });
  }
  if (res.status === 429) {
    throw new ApiFailure({
      kind: "limited",
      message: "Too many requests. Try again in a minute.",
    });
  }
  if (!res.ok) {
    throw new ApiFailure({ kind: "failed", message: "We could not load this. Try again." });
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new ApiFailure({ kind: "failed", message: "We could not load this. Try again." });
  }
  cache.set(path, body);
  return body as T;
}

export type ApiState<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ok"; data: T }
  | { status: "error"; failure: Failure; retry: () => void };

/**
 * Fetch `path` (relative, same origin) once per mount and path. Pass null to stay idle.
 * Aborts on unmount or path change, and answers from the session cache when it can.
 */
export function useApi<T>(path: string | null): ApiState<T> {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: T; failure?: Failure } | null>(null);
  const key = path === null ? "" : `${path}#${attempt}`;

  useEffect(() => {
    if (path === null || cache.has(path)) return;
    const ac = new AbortController();
    fetchJson<T>(path, ac.signal).then(
      (data) => setResult({ key, data }),
      (err) => {
        if (!ac.signal.aborted) setResult({ key, failure: toFailure(err) });
      },
    );
    return () => ac.abort();
  }, [path, key]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  if (path === null) return { status: "idle" };
  if (cache.has(path)) return { status: "ok", data: cache.get(path) as T };
  if (result?.key === key) {
    if (result.failure) return { status: "error", failure: result.failure, retry };
    if (result.data !== undefined) return { status: "ok", data: result.data };
  }
  return { status: "loading" };
}

export interface Paged<T> {
  items: T[];
  next_cursor: string | null;
  /** Company postings with `age=under_year`: how many older ones were left out. */
  over_year_count?: number | null;
}

export interface PagedState<T> {
  state: ApiState<Paged<T>>;
  items: T[];
  hasMore: boolean;
  loadingMore: boolean;
  moreFailure: Failure | null;
  loadMore: () => void;
}

/** A cursor-paged list: the first page through useApi, later pages appended by `loadMore`. */
export function usePaged<T = CompanyPostingsPage["items"][number]>(
  path: string | null,
): PagedState<T> {
  const state = useApi<Paged<T>>(path);
  const [extra, setExtra] = useState<{ path: string; items: T[]; next: string | null } | null>(
    null,
  );
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailure, setMoreFailure] = useState<Failure | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const mine = extra && extra.path === path ? extra : null;
  const first = state.status === "ok" ? state.data : null;
  const next = mine ? mine.next : (first?.next_cursor ?? null);

  const loadMore = useCallback(() => {
    if (!path || !next) return;
    setLoadingMore(true);
    setMoreFailure(null);
    const url = `${path}${path.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(next)}`;
    fetchJson<Paged<T>>(url).then(
      (page) => {
        if (!alive.current) return;
        setExtra((prev) => ({
          path,
          items: [...(prev && prev.path === path ? prev.items : []), ...page.items],
          next: page.next_cursor,
        }));
        setLoadingMore(false);
      },
      (err) => {
        if (!alive.current) return;
        setMoreFailure(toFailure(err));
        setLoadingMore(false);
      },
    );
  }, [path, next]);

  return {
    state,
    items: [...(first?.items ?? []), ...(mine?.items ?? [])],
    hasMore: next !== null,
    loadingMore,
    moreFailure,
    loadMore,
  };
}
