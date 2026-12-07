import type { ApiClient } from "../api";
import { ApiError } from "../api";
import type { Message, Reply, ResponseMap } from "../lib/messages";

export interface RouterDeps {
  api: Pick<ApiClient, "me" | "devSignIn" | "signOut" | "isSignedIn">;
  setBadge: (text: string) => Promise<void> | void;
}

export function badgeText(followUpsDue: number): string {
  return followUpsDue > 0 ? String(Math.min(followUpsDue, 99)) : "";
}

export function createRouter({ api, setBadge }: RouterDeps) {
  async function refreshBadge() {
    if (!(await api.isSignedIn())) {
      await setBadge("");
      return null;
    }
    const me = await api.me();
    await setBadge(badgeText(me.followUpsDue));
    return me;
  }

  async function run(msg: Message): Promise<ResponseMap[Message["type"]]> {
    switch (msg.type) {
      case "badge:refresh":
        return refreshBadge();
      case "me:get": {
        const me = await api.me();
        await setBadge(badgeText(me.followUpsDue));
        return me;
      }
      case "auth:dev": {
        const auth = await api.devSignIn(msg.email, msg.pass);
        await refreshBadge().catch(() => undefined);
        return auth;
      }
      case "auth:signout":
        await api.signOut();
        await setBadge("");
        return null;
      case "auth:status":
        return { signedIn: await api.isSignedIn() };
    }
  }

  return async function handle(msg: Message): Promise<Reply<ResponseMap[Message["type"]]>> {
    try {
      return { ok: true, data: await run(msg) };
    } catch (e) {
      if (e instanceof ApiError) {
        return { ok: false, error: { code: e.code, message: e.message, resetsAt: e.resetsAt } };
      }
      return {
        ok: false,
        error: { code: "unknown", message: e instanceof Error ? e.message : String(e) },
      };
    }
  };
}
