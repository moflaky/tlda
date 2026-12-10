import type { Kv } from "./kv";

/**
 * Appearance (Settings > Appearance). "system" follows the OS through prefers-color-scheme in
 * tokens.css; "light" and "dark" pin it with data-theme on <html>. The choice lives in
 * chrome.storage.local and is mirrored to localStorage, which public/theme-boot.js reads
 * synchronously in <head> so the first paint already has the right colours.
 */
export type ThemePref = "system" | "light" | "dark";
export const THEME_PREFS: readonly ThemePref[] = ["system", "light", "dark"];
export const THEME_KEY = "tlda.theme";
export const DEFAULT_THEME: ThemePref = "system";

export function parseTheme(v: unknown): ThemePref {
  return v === "light" || v === "dark" || v === "system" ? v : DEFAULT_THEME;
}

/** What the user actually sees: an explicit choice wins, "system" follows the OS. */
export function resolveTheme(pref: ThemePref, systemDark: boolean): "light" | "dark" {
  return pref === "system" ? (systemDark ? "dark" : "light") : pref;
}

/** "system" removes the attribute so the media query in tokens.css decides. */
export function applyTheme(
  root: Pick<HTMLElement, "setAttribute" | "removeAttribute">,
  pref: ThemePref,
) {
  if (pref === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", pref);
}

export async function readTheme(local: Kv): Promise<ThemePref> {
  return parseTheme(await local.get(THEME_KEY));
}

/** Saves to chrome.storage.local and refreshes the synchronous mirror used before first paint. */
export async function writeTheme(
  local: Kv,
  pref: ThemePref,
  mirror: Pick<Storage, "setItem" | "removeItem"> | null = safeLocalStorage(),
) {
  await local.set(THEME_KEY, pref);
  mirrorTheme(mirror, pref);
}

export function mirrorTheme(
  mirror: Pick<Storage, "setItem" | "removeItem"> | null,
  pref: ThemePref,
) {
  try {
    if (pref === "system") mirror?.removeItem(THEME_KEY);
    else mirror?.setItem(THEME_KEY, pref);
  } catch {
    /* storage blocked: the stored copy still applies, just after first paint */
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Calls `cb` with the new value when the OS scheme changes. Returns an unsubscribe. */
export function watchSystemDark(
  mq: Pick<MediaQueryList, "matches" | "addEventListener" | "removeEventListener">,
  cb: (dark: boolean) => void,
): () => void {
  const fn = (e: { matches: boolean }) => cb(e.matches);
  mq.addEventListener("change", fn);
  return () => mq.removeEventListener("change", fn);
}
