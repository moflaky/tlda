import { api, ApiError } from "../api";
import { DECODE_PORT, type DecodePortIn, type DecodePortOut, type Message } from "../lib/messages";
import { sessionKv, localKv } from "../lib/kv";
import { createDecodedStore } from "./decoded";
import { createHotkeyHandler } from "./hotkey";
import { createRouter } from "./router";

const decoded = createDecodedStore(localKv, () => Date.now());
const handle = createRouter({
  api,
  setBadge: (text) => chrome.action.setBadgeText({ text }),
  decoded,
  session: sessionKv,
  extensionId: chrome.runtime.id,
});

const onHotkey = createHotkeyHandler({
  activeTabId: async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id,
  openPanel: (tabId) => chrome.sidePanel.open({ tabId }),
  inject: async (tabId) => {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["inject.js"] });
  },
});
chrome.commands.onCommand.addListener((command, tab) => {
  // sidePanel.open needs the user gesture, so it is the first call and is not preceded by an await.
  if (command === "decode") void onHotkey(tab?.id);
});

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  void chrome.action.setBadgeBackgroundColor({ color: "#14161A" }); // = --tl-ink; the badge API cannot read CSS vars.
});
// Also set on every worker start; the behavior persists, but this is cheap and idempotent.
void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

chrome.runtime.onMessage.addListener((msg: Message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  const tabId = sender.tab?.id;
  // Pill click: open the panel synchronously (user gesture), then record the request.
  if (msg.type === "decode:request" && msg.open && tabId !== undefined) {
    void chrome.sidePanel.open({ tabId }).catch(() => undefined);
  }
  void handle(msg, { id: sender.id, tabId }).then(sendResponse);
  return true; // async response
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== DECODE_PORT) return;
  const ctrl = new AbortController();
  const post = (m: DecodePortOut) => {
    try {
      port.postMessage(m);
    } catch {
      /* panel closed */
    }
  };
  port.onDisconnect.addListener(() => ctrl.abort());
  port.onMessage.addListener((m: DecodePortIn) => {
    if (m.type === "cancel") return ctrl.abort();
    void (async () => {
      try {
        for await (const event of api.decode(m.request, ctrl.signal)) {
          if (event.event === "meta") {
            const { job } = m.request;
            await decoded.record(job.url, {
              decodeId: event.data.decodeId,
              title: job.title,
              company: job.company ?? null,
            });
          }
          post({ type: "event", event });
        }
        post({ type: "end" });
      } catch (e) {
        if (ctrl.signal.aborted) return;
        post({
          type: "error",
          error:
            e instanceof ApiError
              ? { code: e.code, message: e.message, resetsAt: e.resetsAt }
              : { code: "unknown", message: e instanceof Error ? e.message : String(e) },
        });
      }
    })();
  });
});
