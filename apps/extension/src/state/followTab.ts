import type { JobInput } from "@tlda/shared";
import { send } from "../lib/messages";

/** The chrome.* surface the panel needs to follow the active tab. Injected so it is testable. */
export interface TabFollowDeps {
  /** Active tab of the current window (the id needs no "tabs" permission). */
  activeTabId(): Promise<number | undefined>;
  /** Asks the tab's content script for its job. Rejects when there is none (unsupported site). */
  getJob(tabId: number): Promise<JobInput | null>;
  /** Tab activated or window focus changed. Returns an unsubscribe. */
  onTabChange(cb: () => void): () => void;
  /** Content script pushed a new job. Returns an unsubscribe. */
  onJobChanged(cb: (job: JobInput | null, senderTabId: number | undefined) => void): () => void;
}

/**
 * Keeps the panel's detected job in step with the active tab: once on start, on every tab or
 * window switch, and whenever the active tab's content script reports a change.
 */
export function followActiveTab(
  deps: TabFollowDeps,
  apply: (job: JobInput | null, tabId: number) => unknown,
): () => void {
  let active: number | undefined;
  let alive = true;

  async function sync() {
    let id: number | undefined;
    try {
      id = await deps.activeTabId();
    } catch {
      return;
    }
    if (!alive || id === undefined) return;
    active = id;
    let job: JobInput | null;
    try {
      job = await deps.getJob(id);
    } catch {
      job = null; // no content script: not a supported site, so nothing is detected here
    }
    if (!alive || active !== id) return; // the user moved on while we waited
    void apply(job ?? null, id);
  }

  const offTab = deps.onTabChange(() => void sync());
  const offJob = deps.onJobChanged((job, senderTabId) => {
    if (senderTabId === undefined || senderTabId !== active) return;
    void apply(job, senderTabId);
  });
  void sync();

  return () => {
    alive = false;
    offTab();
    offJob();
  };
}

/** Real chrome wiring. */
export function chromeTabFollowDeps(): TabFollowDeps {
  return {
    async activeTabId() {
      const id = (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
      // Opened as a tab (dev gallery, e2e), the panel is itself the active tab: not a job page,
      // so leave the detected job alone. In the real side panel getCurrent() is undefined.
      const self = await chrome.tabs.getCurrent().catch(() => undefined);
      return self && self.id === id ? undefined : id;
    },
    async getJob(tabId) {
      const ask = async () =>
        ((await chrome.tabs.sendMessage(tabId, { type: "job:get" })) as JobInput | null) ?? null;
      try {
        return await ask();
      } catch (e) {
        // No content script answered: the page may have been reached by client-side navigation.
        // The worker injects it on supported pages; the script then pushes `job:changed` itself.
        const injected = await send({ type: "content:ensure", tabId }).catch(() => false);
        if (!injected) throw e;
        return ask().catch(() => null);
      }
    },
    onTabChange(cb) {
      chrome.tabs.onActivated.addListener(cb);
      chrome.windows.onFocusChanged.addListener(cb);
      return () => {
        chrome.tabs.onActivated.removeListener(cb);
        chrome.windows.onFocusChanged.removeListener(cb);
      };
    },
    onJobChanged(cb) {
      const l = (
        msg: { type?: string; job?: JobInput | null },
        sender: chrome.runtime.MessageSender,
      ) => {
        if (msg?.type === "job:changed") cb(msg.job ?? null, sender.tab?.id);
      };
      chrome.runtime.onMessage.addListener(l);
      return () => chrome.runtime.onMessage.removeListener(l);
    },
  };
}
