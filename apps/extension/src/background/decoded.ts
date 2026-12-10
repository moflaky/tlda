import { jobKey } from "../lib/jobkey";
import type { Kv } from "../lib/kv";

export const DECODED_WINDOW_MS = 24 * 60 * 60 * 1000;
const KEY = "tlda.decoded";
const NOTE_KEY = "tlda.sharedNoteSeen";

export interface DecodedRecord {
  decodeId: string;
  title: string;
  company: string | null;
  /** Epoch ms of the decode, from the injected clock. */
  at: number;
}

/** Remembers which jobs were decoded recently so the apply watcher can ask "Applied?". */
export function createDecodedStore(kv: Kv, now: () => number) {
  const load = async () => (await kv.get<Record<string, DecodedRecord>>(KEY)) ?? {};
  return {
    async record(url: string, rec: Omit<DecodedRecord, "at">): Promise<void> {
      const t = now();
      const all = await load();
      const live = Object.fromEntries(
        Object.entries(all).filter(([, r]) => t - r.at <= DECODED_WINDOW_MS),
      );
      live[jobKey(url)] = { ...rec, at: t };
      await kv.set(KEY, live);
    },
    async find(url: string): Promise<DecodedRecord | null> {
      const r = (await load())[jobKey(url)];
      return r && now() - r.at <= DECODED_WINDOW_MS ? r : null;
    },
    /** A deleted decode must not prompt "Applied?" (its tracker row is gone). */
    async forget(decodeId: string): Promise<void> {
      const all = await load();
      const kept = Object.fromEntries(
        Object.entries(all).filter(([, r]) => r.decodeId !== decodeId),
      );
      if (Object.keys(kept).length !== Object.keys(all).length) await kv.set(KEY, kept);
    },
    /** First toast ever shows the extra "your outcome is shared anonymously" line. */
    async isFirstToast(): Promise<boolean> {
      return !(await kv.get<boolean>(NOTE_KEY));
    },
    async markNoteSeen(): Promise<void> {
      await kv.set(NOTE_KEY, true);
    },
    /** Account deletion: forget every decode and the shared-note flag. */
    async clear(): Promise<void> {
      await kv.remove(KEY);
      await kv.remove(NOTE_KEY);
    },
  };
}
export type DecodedStore = ReturnType<typeof createDecodedStore>;
