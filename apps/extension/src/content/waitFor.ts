/**
 * One-shot wait for `selector` to appear (hotkey path on slow-rendering pages such as Workday).
 * Resolves true when it exists, false after `timeoutMs`. The passive pill path does not use
 * this: the controller's watcher already re-reads the page on every mutation while no job is detected.
 */
export function waitForElement(
  doc: Document,
  selector: string,
  timeoutMs = 5000,
): Promise<boolean> {
  if (doc.querySelector(selector)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      mo.disconnect();
      clearTimeout(timer);
      resolve(ok);
    };
    const mo = new MutationObserver(() => {
      if (doc.querySelector(selector)) done(true);
    });
    const timer = setTimeout(() => done(!!doc.querySelector(selector)), timeoutMs);
    mo.observe(doc.documentElement, { childList: true, subtree: true });
  });
}
