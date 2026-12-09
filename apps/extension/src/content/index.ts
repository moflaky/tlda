// Content script entry (document_idle, supported job sites only).
import { send, type ContentMessage, type JobChanged } from "../lib/messages";
import { localKv, syncKv } from "../lib/kv";
import { readSettings, watchSettings } from "../lib/settings";
import { startContent } from "./controller";
import { createOverlay } from "./overlay";

function boot(): void {
  const overlay = createOverlay(document);

  const content = startContent({
    doc: document,
    win: window,
    overlay,
    now: () => new Date(),
    send,
    getSettings: () => readSettings(syncKv, localKv),
    onSettingsChange: watchSettings,
    onJobChange: (job) => {
      const msg: JobChanged = { type: "job:changed", job };
      // No receiver (panel closed) rejects; that is fine.
      void Promise.resolve(chrome.runtime.sendMessage(msg)).catch(() => undefined);
    },
  });

  // Hide the pill while a decode is running in the side panel.
  chrome.runtime.onMessage.addListener((msg: ContentMessage, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id) return false;
    if (msg.type === "pill:busy") content.setBusy(msg.busy);
    if (msg.type === "job:get") sendResponse(content.current());
    return false;
  });
}

// The manifest injects this on page load and the worker injects it again after client-side
// navigation (see background/ensureContent.ts). A second copy in the same world must do nothing.
const FLAG = "__tldaContent";
const world = window as unknown as Record<string, unknown>;
if (!world[FLAG]) {
  world[FLAG] = true;
  boot();
}
