import { DECODE_PORT, send, type DecodePortIn, type DecodePortOut } from "../lib/messages";
import { localKv, sessionKv, syncKv } from "../lib/kv";
import type { AppDeps } from "./store";

/** Real dependencies for the side panel. Tests pass fakes to createAppStore instead. */
export function chromeDeps(devAuth: boolean): AppDeps {
  return {
    send,
    local: localKv,
    session: sessionKv,
    sync: syncKv,
    now: () => new Date(),
    devAuth,
    openTab: (url) => chrome.tabs.create({ url }),
    saveFile(name, text, type) {
      // Blob + object URL + <a download>: works in the panel without the `downloads` permission.
      const url = URL.createObjectURL(new Blob([text], { type }));
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    startDecode(request, tabId, onMessage) {
      const port = chrome.runtime.connect({ name: DECODE_PORT });
      port.onMessage.addListener((m: DecodePortOut) => onMessage(m));
      const out = (m: DecodePortIn) => port.postMessage(m);
      out({ type: "start", request, ...(tabId !== undefined ? { tabId } : {}) });
      return {
        cancel() {
          try {
            out({ type: "cancel" });
            port.disconnect();
          } catch {
            /* already closed */
          }
        },
      };
    },
  };
}
