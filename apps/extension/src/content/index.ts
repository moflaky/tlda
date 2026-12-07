// Content script entry (document_idle, supported job sites only).
import { send, type ContentMessage } from "../lib/messages";
import { localKv } from "../lib/kv";
import { readSettings, watchSettings } from "../lib/settings";
import { startContent } from "./controller";
import { createOverlay } from "./overlay";

const overlay = createOverlay(document);

const content = startContent({
  doc: document,
  win: window,
  overlay,
  now: () => new Date(),
  send,
  getSettings: () => readSettings(localKv),
  onSettingsChange: watchSettings,
});

// Hide the pill while a decode is running in the side panel (P1-18 wires the sender; nothing sends it yet).
chrome.runtime.onMessage.addListener((msg: ContentMessage) => {
  if (msg.type === "pill:busy") content.setBusy(msg.busy);
});
