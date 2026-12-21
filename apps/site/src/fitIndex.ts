import { useCallback, useEffect, useState } from "react";
import type { FitCompany, FitEntry, FitIndexManifest, FitIndexPart } from "@tlda/shared";
import { fetchJson, toFailure, type Failure } from "./api";

/** The downloaded index, flattened: every entry, and the company each one belongs to. */
export interface LoadedIndex {
  manifest: FitIndexManifest;
  entries: FitEntry[];
  companyOf: Map<FitEntry, FitCompany>;
}

export type IndexState =
  | { status: "loading" }
  | { status: "ok"; index: LoadedIndex }
  | { status: "error"; failure: Failure; retry: () => void };

/** Join parts into one list. Entries point at a company by position within their own part. */
export function flattenParts(
  manifest: FitIndexManifest,
  parts: readonly FitIndexPart[],
): LoadedIndex {
  const entries: FitEntry[] = [];
  const companyOf = new Map<FitEntry, FitCompany>();
  for (const part of parts) {
    for (const e of part.entries) {
      entries.push(e);
      const c = part.companies[e.c];
      if (c) companyOf.set(e, c);
    }
  }
  return { manifest, entries, companyOf };
}

/** Parts to download: with "remote only" on, only the remote ones. */
export function partsToFetch(manifest: FitIndexManifest, remote: boolean): string[] {
  return manifest.parts.filter((p) => !remote || p.remote).map((p) => p.name);
}

/**
 * Downloads the manifest, then each part it lists. Parts are kept for the life of the tab by the
 * shared fetch cache, so toggling remote does not download twice.
 */
export function useFitIndex(enabled: boolean, remote: boolean): IndexState {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<IndexState>({ status: "loading" });
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!enabled) return;
    const ac = new AbortController();
    setState({ status: "loading" });
    (async () => {
      const manifest = await fetchJson<FitIndexManifest>("/v1/fit/index", ac.signal);
      const names = partsToFetch(manifest, remote);
      const parts = await Promise.all(
        names.map((n) =>
          fetchJson<FitIndexPart>(`/v1/fit/index/${encodeURIComponent(n)}`, ac.signal),
        ),
      );
      return flattenParts(manifest, parts);
    })().then(
      (index) => {
        if (!ac.signal.aborted) setState({ status: "ok", index });
      },
      (err) => {
        if (!ac.signal.aborted) setState({ status: "error", failure: toFailure(err), retry });
      },
    );
    return () => ac.abort();
  }, [enabled, remote, attempt, retry]);

  return state;
}
