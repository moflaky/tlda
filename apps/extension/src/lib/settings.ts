import type { Kv } from "./kv";

/**
 * Behavior toggles (DESIGN.md screen 10, "Behavior" card). They live in chrome.storage.sync so
 * they follow the user across Chrome profiles. Before P2-04 they lived in chrome.storage.local:
 * `readSettings` migrates that copy once (read sync first, fall back to local, then move it).
 */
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

/** `sync` is the source of truth; `legacy` (the old local copy) is read only until migrated. */
export async function readSettings(sync: Kv, legacy?: Kv): Promise<Settings> {
  const current = await sync.get<Partial<Settings>>(SETTINGS_KEY);
  if (current !== undefined) return { ...DEFAULT_SETTINGS, ...current };
  const old = legacy ? await legacy.get<Partial<Settings>>(SETTINGS_KEY) : undefined;
  if (old === undefined) return DEFAULT_SETTINGS;
  const migrated = { ...DEFAULT_SETTINGS, ...old };
  try {
    await sync.set(SETTINGS_KEY, migrated);
    await legacy!.remove(SETTINGS_KEY); // only once the sync copy is safely written
  } catch {
    /* sync unavailable: keep the local copy and try again next time */
  }
  return migrated;
}

export async function writeSettings(
  sync: Kv,
  patch: Partial<Settings>,
  legacy?: Kv,
): Promise<Settings> {
  const next = { ...(await readSettings(sync, legacy)), ...patch };
  await sync.set(SETTINGS_KEY, next);
  await legacy?.remove(SETTINGS_KEY);
  return next;
}

/** Calls `cb` whenever settings change (sync, or the legacy local copy). Returns an unsubscribe. */
export function watchSettings(cb: () => void): () => void {
  const fn = (changes: Record<string, unknown>, area: string) => {
    if ((area === "sync" || area === "local") && SETTINGS_KEY in changes) cb();
  };
  chrome.storage.onChanged.addListener(fn);
  return () => chrome.storage.onChanged.removeListener(fn);
}
