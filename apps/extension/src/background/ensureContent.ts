/**
 * Single-page apps (LinkedIn) navigate client-side from a page the content script never matched
 * (/feed) to one it does (/jobs/...): the manifest only injects on full loads. This injects the
 * built content script on demand, with chrome.scripting and the host permissions we already hold.
 */

/** Converts a Chrome match pattern ("https://*.example.com/jobs/*") to a RegExp. */
export function matchPatternToRegExp(pattern: string): RegExp | null {
  const m = /^(https?|\*):\/\/(\*|\*\.[^/*]+|[^/*]+)(\/.*)$/.exec(pattern);
  if (!m) return null;
  const [, scheme, host, path] = m as unknown as [string, string, string, string];
  const esc = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  const schemeRe = scheme === "*" ? "https?" : scheme;
  const hostRe =
    host === "*"
      ? "[^/]+"
      : host.startsWith("*.")
        ? `(?:[^/]+\\.)?${esc(host.slice(2))}`
        : esc(host);
  const pathRe = path.split("*").map(esc).join(".*");
  return new RegExp(`^${schemeRe}://${hostRe}${pathRe}$`);
}

export interface EnsureContentDeps {
  /** Manifest content_scripts[0].matches. */
  matches: readonly string[];
  /** Manifest content_scripts[0].js (the CRXJS loader file name changes with every build). */
  files: readonly string[];
  /** True when a content script answers in the tab. */
  ping(tabId: number): Promise<boolean>;
  inject(tabId: number, files: string[]): Promise<void>;
}

export function createContentEnsurer(deps: EnsureContentDeps) {
  const patterns = deps.matches.map(matchPatternToRegExp).filter((r): r is RegExp => r !== null);
  const inflight = new Map<number, Promise<boolean>>();

  const supports = (url: string | undefined): boolean => !!url && patterns.some((p) => p.test(url));

  /** Resolves true when a content script is (now) running in the tab. Never throws. */
  function ensure(tabId: number, url: string | undefined): Promise<boolean> {
    if (!supports(url) || deps.files.length === 0) return Promise.resolve(false);
    const running = inflight.get(tabId);
    if (running) return running;
    const p = (async () => {
      try {
        if (await deps.ping(tabId)) return true;
        // The content script guards against a second copy (window flag), so a race with the
        // manifest's own injection is harmless.
        await deps.inject(tabId, [...deps.files]);
        return true;
      } catch {
        return false; // tab closed, discarded or not injectable (chrome:// etc.)
      }
    })().finally(() => inflight.delete(tabId));
    inflight.set(tabId, p);
    return p;
  }

  return { ensure, supports };
}
