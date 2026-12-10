import { api } from "../api";
import {
  DECODE_PORT,
  type ContentMessage,
  type DecodePortIn,
  type DecodePortOut,
  type Message,
} from "../lib/messages";
import { sessionKv, localKv } from "../lib/kv";
import { createContentEnsurer } from "./ensureContent";
import { createDecodedStore } from "./decoded";
import { createDecodeSession } from "./decodePort";
import { createGoogleSignIn } from "./googleAuth";
import { createHotkeyHandler } from "./hotkey";
import { createRouter } from "./router";

const contentScript = chrome.runtime.getManifest().content_scripts?.[0];
const content = createContentEnsurer({
  matches: contentScript?.matches ?? [],
  files: contentScript?.js ?? [],
  ping: (tabId) =>
    chrome.tabs.sendMessage(tabId, { type: "job:get" } satisfies ContentMessage).then(
      () => true,
      () => false,
    ),
  inject: async (tabId, files) => {
    await chrome.scripting.executeScript({ target: { tabId }, files });
  },
});
// Client-side navigation (LinkedIn feed -> jobs) changes the URL without loading the manifest's
// content script. The URL is visible here because it matches a host permission.
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.status === "complete") void content.ensure(tabId, tab.url);
});

const decoded = createDecodedStore(localKv, () => Date.now());
const handle = createRouter({
  api,
  googleSignIn: createGoogleSignIn({
    identity: chrome.identity,
    startUrl: api.authStartUrl,
    exchange: api.exchangeCode,
  }),
  setBadge: (text) => chrome.action.setBadgeText({ text }),
  decoded,
  session: sessionKv,
  local: localKv,
  extensionId: chrome.runtime.id,
  ensureContent: async (tabId) => {
    const tab = await chrome.tabs.get(tabId);
    return content.ensure(tabId, tab.url);
  },
});

const onHotkey = createHotkeyHandler({
  activeTabId: async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id,
  openPanel: (tabId) => chrome.sidePanel.open({ tabId }),
  inject: async (tabId) => {
    // The pill and apply watcher too, when the page was reached by client-side navigation.
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    await content.ensure(tabId, tab?.url);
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
  // Content -> panel broadcast; the worker has nothing to do with it.
  if ((msg as { type: string }).type === "job:changed") return false;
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
  const session = createDecodeSession({
    decode: (request, signal) => api.decode(request, signal),
    decoded,
    setPillBusy: (tabId, busy) => {
      const msg: ContentMessage = { type: "pill:busy", busy };
      // No content script on that tab (or the tab is gone): nothing to hide.
      void chrome.tabs.sendMessage(tabId, msg).catch(() => undefined);
    },
    post: (m: DecodePortOut) => {
      try {
        port.postMessage(m);
      } catch {
        /* panel closed */
      }
    },
  });
  port.onDisconnect.addListener(() => session.dispose());
  port.onMessage.addListener((m: DecodePortIn) => session.onMessage(m));
});
