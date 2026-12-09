import type { AuthResponse } from "@tlda/shared";
import type { ApiClient } from "../api";
import { ApiError } from "../api";
import {
  listQueryString,
  PENDING_DECODE_KEY,
  type Message,
  type PendingDecode,
  type Reply,
  type ResponseMap,
} from "../lib/messages";
import type { Kv } from "../lib/kv";
import { trackPendingDelete } from "../state/pendingDeletes";
import type { DecodedStore } from "./decoded";

export interface RouterDeps {
  api: Pick<
    ApiClient,
    | "me"
    | "updateMe"
    | "checkout"
    | "devSignIn"
    | "signOut"
    | "deleteAccount"
    | "deleteDecode"
    | "clearDecodes"
    | "exportCsv"
    | "isSignedIn"
    | "setStatus"
    | "listDecodes"
    | "getDecode"
    | "followUps"
    | "demo"
    | "tailor"
  >;
  /** chrome.identity web-auth flow + /auth/exchange (see googleAuth.ts). Stores the session. */
  googleSignIn: () => Promise<AuthResponse>;
  setBadge: (text: string) => Promise<void> | void;
  decoded: DecodedStore;
  /** storage.session: hands a requested decode to the side panel. */
  session: Kv;
  /** storage.local: the retry list of unconfirmed deletes. */
  local?: Kv;
  /** chrome.runtime.id: messages from any other sender are rejected. */
  extensionId: string;
  /** Injects the content script into a supported tab that has none. True when one is running. */
  ensureContent?: (tabId: number) => Promise<boolean>;
}

export interface Sender {
  id?: string;
  tabId?: number;
}

export function badgeText(followUpsDue: number): string {
  return followUpsDue > 0 ? String(Math.min(followUpsDue, 99)) : "";
}

export function createRouter({
  api,
  googleSignIn,
  setBadge,
  decoded,
  session,
  local,
  extensionId,
  ensureContent,
}: RouterDeps) {
  async function refreshBadge() {
    if (!(await api.isSignedIn())) {
      await setBadge("");
      return null;
    }
    const me = await api.me();
    await setBadge(badgeText(me.followUpsDue));
    return me;
  }

  const CONTENT_ONLY: ReadonlySet<Message["type"]> = new Set([
    "apply:check",
    "apply:confirm",
    "decode:request",
  ]);

  async function run(msg: Message, sender: Sender): Promise<ResponseMap[Message["type"]]> {
    switch (msg.type) {
      case "badge:refresh":
        return refreshBadge();
      case "me:get": {
        const me = await api.me();
        await setBadge(badgeText(me.followUpsDue));
        return me;
      }
      case "me:update": {
        const me = await api.updateMe({ shareOutcomes: msg.shareOutcomes });
        await setBadge(badgeText(me.followUpsDue));
        return me;
      }
      case "auth:dev": {
        const auth = await api.devSignIn(msg.email, msg.pass);
        await refreshBadge().catch(() => undefined);
        return auth;
      }
      case "auth:google": {
        const auth = await googleSignIn();
        await refreshBadge().catch(() => undefined);
        return auth;
      }
      case "auth:signout":
        await api.signOut();
        await setBadge("");
        return null;
      case "account:delete":
        await api.deleteAccount();
        await decoded.clear();
        await setBadge("");
        return null;
      case "decodes:export":
        return { csv: await api.exportCsv() };
      case "auth:status":
        return { signedIn: await api.isSignedIn() };
      case "decodes:list": {
        return api.listDecodes(listQueryString(msg.query));
      }
      case "decodes:get":
        return api.getDecode(msg.id);
      case "decodes:delete":
        await api.deleteDecode(msg.id); // 404 counts as done
        // The worker owns the request: once it is confirmed, a reopened panel must not resend it.
        if (local && msg.userId !== undefined) {
          await trackPendingDelete(local, msg.userId, msg.id, false).catch(() => undefined);
        }
        await decoded.forget(msg.id);
        await refreshBadge().catch(() => undefined); // its follow-ups went with it
        return null;
      case "decodes:clear":
        await api.clearDecodes();
        await decoded.clear();
        await setBadge("");
        return null;
      case "content:ensure":
        return ensureContent ? ensureContent(msg.tabId) : false;
      case "followups:get":
        return api.followUps();
      case "demo:get":
        return api.demo();
      case "tailor:run":
        return api.tailor(msg.decodeId, msg.req);
      case "billing:checkout":
        return api.checkout();
      case "status:set": {
        const summary = await api.setStatus(msg.decodeId, msg.req);
        await refreshBadge().catch(() => undefined); // follow-ups were (re)scheduled
        return summary;
      }
      case "apply:check": {
        const rec = await decoded.find(msg.url);
        if (!rec) return null;
        return {
          decodeId: rec.decodeId,
          title: rec.title,
          company: rec.company,
          firstTime: await decoded.isFirstToast(),
        };
      }
      case "apply:confirm": {
        const summary = await api.setStatus(msg.decodeId, {
          status: "applied",
          via: "apply_click_toast",
        });
        await decoded.markNoteSeen();
        return summary;
      }
      case "decode:request": {
        if (sender.tabId === undefined) throw new Error("decode:request needs a tab");
        const pending: PendingDecode = { tabId: sender.tabId, job: msg.job };
        await session.set(PENDING_DECODE_KEY, pending);
        return null;
      }
    }
  }

  return async function handle(
    msg: Message,
    sender: Sender,
  ): Promise<Reply<ResponseMap[Message["type"]]>> {
    try {
      if (sender.id !== extensionId) throw new Error("Unknown sender");
      if (CONTENT_ONLY.has(msg.type) && sender.tabId === undefined) {
        throw new Error("Message must come from a tab");
      }
      return { ok: true, data: await run(msg, sender) };
    } catch (e) {
      if (e instanceof ApiError) {
        return {
          ok: false,
          error: { code: e.code, message: e.message, resetsAt: e.resetsAt, status: e.status },
        };
      }
      return {
        ok: false,
        error: { code: "unknown", message: e instanceof Error ? e.message : String(e) },
      };
    }
  };
}
