/**
 * Calls `onChange` (debounced) when the page may have switched jobs. A content script lives in an
 * isolated world, so patching history.pushState would miss the page's own calls; instead we
 * combine the Navigation API (where present), popstate/hashchange, and a MutationObserver (the
 * SPA re-renders the detail pane on every switch). The callback compares URL and job itself.
 */
export function watchNavigation(
  win: Window,
  doc: Document,
  onChange: () => void,
  debounceMs = 300,
  maxWaitMs = 800,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let maxTimer: ReturnType<typeof setTimeout> | undefined;
  const fire = () => {
    clearTimeout(timer);
    clearTimeout(maxTimer);
    timer = maxTimer = undefined;
    try {
      onChange();
    } catch {
      /* never surface errors into the page */
    }
  };
  // Debounce, but with a max wait so a constantly mutating DOM cannot postpone refresh forever.
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(fire, debounceMs);
    maxTimer ??= setTimeout(fire, maxWaitMs);
  };
  const nav = (win as unknown as { navigation?: EventTarget }).navigation;
  nav?.addEventListener("navigatesuccess", schedule);
  win.addEventListener("popstate", schedule);
  win.addEventListener("hashchange", schedule);
  const mo = new MutationObserver(schedule);
  mo.observe(doc.body ?? doc.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  return () => {
    clearTimeout(timer);
    clearTimeout(maxTimer);
    nav?.removeEventListener("navigatesuccess", schedule);
    win.removeEventListener("popstate", schedule);
    win.removeEventListener("hashchange", schedule);
    mo.disconnect();
  };
}
