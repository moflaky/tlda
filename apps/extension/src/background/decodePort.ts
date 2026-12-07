import type { DecodeEvent, DecodeRequest } from "@tlda/shared";
import { ApiError } from "../api";
import type { DecodePortIn, DecodePortOut } from "../lib/messages";
import type { DecodedStore } from "./decoded";

export interface DecodeSessionDeps {
  decode(request: DecodeRequest, signal: AbortSignal): AsyncIterable<DecodeEvent>;
  decoded: DecodedStore;
  /** Tells the tab's content script to hide or show the pill. Must never throw. */
  setPillBusy(tabId: number, busy: boolean): void;
  post(message: DecodePortOut): void;
}

export function toPortError(e: unknown): Extract<DecodePortOut, { type: "error" }>["error"] {
  return e instanceof ApiError
    ? { code: e.code, message: e.message, resetsAt: e.resetsAt }
    : { code: "unknown", message: e instanceof Error ? e.message : String(e) };
}

/**
 * One side-panel decode over a long-lived port. Streams events out, remembers the decode for the
 * apply watcher, and keeps the on-page pill hidden while it runs (cleared on end, error, cancel or
 * the panel closing).
 */
export function createDecodeSession(deps: DecodeSessionDeps) {
  const ctrl = new AbortController();
  let busyTab: number | undefined;

  const clearBusy = () => {
    if (busyTab !== undefined) deps.setPillBusy(busyTab, false);
    busyTab = undefined;
  };

  async function run(request: DecodeRequest, tabId: number | undefined) {
    if (tabId !== undefined) {
      busyTab = tabId;
      deps.setPillBusy(tabId, true);
    }
    try {
      for await (const event of deps.decode(request, ctrl.signal)) {
        if (event.event === "meta") {
          const { job } = request;
          await deps.decoded.record(job.url, {
            decodeId: event.data.decodeId,
            title: job.title,
            company: job.company ?? null,
          });
        }
        deps.post({ type: "event", event });
      }
      deps.post({ type: "end" });
    } catch (e) {
      if (!ctrl.signal.aborted) deps.post({ type: "error", error: toPortError(e) });
    } finally {
      clearBusy();
    }
  }

  return {
    onMessage(m: DecodePortIn): void {
      if (m.type === "cancel") ctrl.abort();
      else void run(m.request, m.tabId);
    },
    /** The panel closed or the port dropped. */
    dispose(): void {
      ctrl.abort();
      clearBusy();
    },
  };
}
