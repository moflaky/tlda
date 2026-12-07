import { api, ApiError } from "../api";
import { DECODE_PORT, type DecodePortIn, type DecodePortOut, type Message } from "../lib/messages";
import { createRouter } from "./router";

const handle = createRouter({
  api,
  setBadge: (text) => chrome.action.setBadgeText({ text }),
});

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  void chrome.action.setBadgeBackgroundColor({ color: "#14161A" }); // = --tl-ink; the badge API cannot read CSS vars;
});
// Also set on every worker start; the behavior persists, but this is cheap and idempotent.
void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

chrome.runtime.onMessage.addListener((msg: Message, _sender, sendResponse) => {
  void handle(msg).then(sendResponse);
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
