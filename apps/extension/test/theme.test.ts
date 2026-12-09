import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { memoryKv } from "../src/lib/kv";
import {
  applyTheme,
  DEFAULT_THEME,
  mirrorTheme,
  parseTheme,
  readTheme,
  resolveTheme,
  THEME_KEY,
  watchSystemDark,
  writeTheme,
} from "../src/lib/theme";

const attrs = () => {
  const m = new Map<string, string>();
  return {
    m,
    setAttribute: (k: string, v: string) => void m.set(k, v),
    removeAttribute: (k: string) => void m.delete(k),
  };
};
const store = () => {
  const m = new Map<string, string>();
  return {
    m,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

describe("theme resolution", () => {
  it("an explicit choice wins; System follows the OS", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("anything unknown falls back to System", () => {
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("system")).toBe("system");
    for (const bad of [undefined, null, "", "sepia", 3, {}])
      expect(parseTheme(bad)).toBe(DEFAULT_THEME);
  });

  it("applies data-theme for Light and Dark and removes it for System", () => {
    const root = attrs();
    applyTheme(root, "dark");
    expect(root.m.get("data-theme")).toBe("dark");
    applyTheme(root, "light");
    expect(root.m.get("data-theme")).toBe("light");
    applyTheme(root, "system");
    expect(root.m.has("data-theme")).toBe(false);
  });

  it("re-resolves when the OS scheme changes, and stops after unsubscribe", () => {
    const listeners = new Set<(e: { matches: boolean }) => void>();
    const mq = {
      matches: false,
      addEventListener: (_: "change", fn: (e: { matches: boolean }) => void) =>
        void listeners.add(fn),
      removeEventListener: (_: "change", fn: (e: { matches: boolean }) => void) =>
        void listeners.delete(fn),
    };
    const seen: Array<"light" | "dark"> = [];
    const stop = watchSystemDark(mq as never, (dark) => seen.push(resolveTheme("system", dark)));
    listeners.forEach((fn) => fn({ matches: true }));
    listeners.forEach((fn) => fn({ matches: false }));
    expect(seen).toEqual(["dark", "light"]);
    stop();
    expect(listeners.size).toBe(0);
  });
});

describe("theme storage", () => {
  it("defaults to System, saves to chrome.storage.local and mirrors for first paint", async () => {
    const local = memoryKv();
    const mirror = store();
    expect(await readTheme(local)).toBe("system");
    await writeTheme(local, "dark", mirror);
    expect(await local.get(THEME_KEY)).toBe("dark");
    expect(mirror.m.get(THEME_KEY)).toBe("dark");
    expect(await readTheme(local)).toBe("dark");
    await writeTheme(local, "system", mirror);
    expect(mirror.m.has(THEME_KEY)).toBe(false); // nothing to pin: the media query decides
  });

  it("a blocked mirror never breaks saving", async () => {
    const throwing = {
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => mirrorTheme(throwing, "dark")).not.toThrow();
    const local = memoryKv();
    await writeTheme(local, "light", throwing);
    expect(await readTheme(local)).toBe("light");
  });
});

describe("theme-boot.js (runs in <head> before first paint)", () => {
  const code = readFileSync(new URL("../public/theme-boot.js", import.meta.url), "utf8");
  const run = (stored: string | null, throws = false) => {
    const root = attrs();
    const document = { documentElement: root };
    const localStorage = {
      getItem: (k: string) => {
        if (throws) throw new Error("blocked");
        return k === THEME_KEY ? stored : null;
      },
    };
    new Function("document", "localStorage", code)(document, localStorage);
    return root.m.get("data-theme");
  };

  it("pins Light or Dark from the mirror, leaves System alone", () => {
    expect(run("dark")).toBe("dark");
    expect(run("light")).toBe("light");
    expect(run(null)).toBeUndefined();
    expect(run("sepia")).toBeUndefined();
  });

  it("survives blocked storage", () => {
    expect(run(null, true)).toBeUndefined();
  });

  it("is a classic script loaded before the module bundle (no flash, no inline script for MV3)", () => {
    const html = readFileSync(new URL("../src/sidepanel/index.html", import.meta.url), "utf8");
    const boot = html.indexOf('src="/theme-boot.js"');
    expect(boot).toBeGreaterThan(-1);
    expect(boot).toBeLessThan(html.indexOf('type="module"'));
    expect(html.slice(boot - 40, boot)).not.toContain('type="module"');
  });
});
