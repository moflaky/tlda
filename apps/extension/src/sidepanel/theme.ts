import { useCallback, useEffect, useState } from "react";
import { localKv } from "../lib/kv";
import {
  applyTheme,
  mirrorTheme,
  parseTheme,
  readTheme,
  resolveTheme,
  THEME_KEY,
  watchSystemDark,
  writeTheme,
  type ThemePref,
} from "../lib/theme";

const dark = () =>
  typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;

/** Start-up: bring the stored choice (the source of truth) in line with what theme-boot.js applied. */
export async function initTheme(): Promise<void> {
  try {
    const pref = await readTheme(localKv);
    applyTheme(document.documentElement, pref);
    mirrorTheme(localStorage, pref);
  } catch {
    /* not in an extension page (gallery, tests) */
  }
}

/** The current choice plus what it resolves to; follows other panels and OS scheme changes. */
export function useThemePref() {
  const [pref, setPref] = useState<ThemePref>("system");
  const [systemDark, setSystemDark] = useState(() => dark()?.matches ?? false);

  useEffect(() => {
    let live = true;
    Promise.resolve()
      .then(() => readTheme(localKv))
      .then(
        (p) => live && setPref(p),
        () => undefined,
      );
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      const c = changes[THEME_KEY];
      if (area !== "local" || !c) return;
      const p = parseTheme(c.newValue);
      setPref(p);
      applyTheme(document.documentElement, p);
      mirrorTheme(localStorage, p);
    };
    // Guarded: component tests stub only part of chrome.
    const changed = typeof chrome === "undefined" ? undefined : chrome.storage?.onChanged;
    changed?.addListener(onChange);
    const mq = dark();
    const stop = mq ? watchSystemDark(mq, setSystemDark) : undefined;
    return () => {
      live = false;
      changed?.removeListener(onChange);
      stop?.();
    };
  }, []);

  const choose = useCallback(async (next: ThemePref) => {
    setPref(next);
    applyTheme(document.documentElement, next);
    await writeTheme(localKv, next);
  }, []);

  return { pref, resolved: resolveTheme(pref, systemDark), choose };
}
