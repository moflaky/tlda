import type { Kv } from "./kv";

/** Behavior toggles (DESIGN.md screen 13, "Behavior" card). Stored in chrome.storage.local. */
export interface Settings {
  /** Show the on-page pill on job pages. */
  showPill: boolean;
  /** Ask "Applied?" after the user clicks Apply on a decoded job. */
  askApplied: boolean;
  /** Auto-decode when the panel opens. Off by default because it spends quota. */
  autoDecode: boolean;
}

export const DEFAULT_SETTINGS: Settings = { showPill: true, askApplied: true, autoDecode: false };
export const SETTINGS_KEY = "tlda.settings";

export async function readSettings(kv: Kv): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...((await kv.get<Partial<Settings>>(SETTINGS_KEY)) ?? {}) };
}

export async function writeSettings(kv: Kv, patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await readSettings(kv)), ...patch };
  await kv.set(SETTINGS_KEY, next);
  return next;
}

/** Calls `cb` whenever settings change in chrome.storage.local. Returns an unsubscribe. */
export function watchSettings(cb: () => void): () => void {
  const fn = (changes: Record<string, unknown>, area: string) => {
    if (area === "local" && SETTINGS_KEY in changes) cb();
  };
  chrome.storage.onChanged.addListener(fn);
  return () => chrome.storage.onChanged.removeListener(fn);
}
