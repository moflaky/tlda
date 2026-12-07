import type {
  AuthResponse,
  DecodeEvent,
  DecodeRequest,
  DecodeSummary,
  JobInput,
  MeResponse,
} from "@tlda/shared";

/** One-shot request/response messages (panel/content → service worker). */
export type Message =
  | { type: "badge:refresh" }
  | { type: "me:get" }
  | { type: "auth:dev"; email: string; pass?: boolean }
  | { type: "auth:signout" }
  | { type: "auth:status" }
  /** Content → worker: user clicked Apply on `url`. Was it decoded in the last 24 h? */
  | { type: "apply:check"; url: string }
  /** Content → worker: user tapped Yes on the toast. PATCHes the tracker to `applied`. */
  | { type: "apply:confirm"; decodeId: string }
  /**
   * Content → worker: start a decode for the page's job. `open` is true when the message comes
   * from a user gesture (pill click) so the worker can open the side panel for the tab; the
   * hotkey path opens the panel itself. `job` is null when nothing could be extracted.
   */
  | { type: "decode:request"; job: JobInput | null; open: boolean };

export interface ResponseMap {
  "badge:refresh": MeResponse | null;
  "me:get": MeResponse;
  "auth:dev": AuthResponse;
  "auth:signout": null;
  "auth:status": { signedIn: boolean };
  "apply:check": ApplyCheck | null;
  "apply:confirm": DecodeSummary;
  "decode:request": null;
}

/** Worker → content script. */
export type ContentMessage = { type: "pill:busy"; busy: boolean };

export interface ApplyCheck {
  decodeId: string;
  title: string;
  company: string | null;
  /** True until the first toast was confirmed: adds the "shared anonymously" line. */
  firstTime: boolean;
}

/** Where the worker leaves a requested decode for the side panel (storage.session). */
export const PENDING_DECODE_KEY = "tlda.pendingDecode";
export interface PendingDecode {
  tabId: number;
  job: JobInput | null;
}

export type Reply<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; resetsAt?: string } };

export async function send<M extends Message>(msg: M): Promise<ResponseMap[M["type"]]> {
  const reply = (await chrome.runtime.sendMessage(msg)) as Reply<ResponseMap[M["type"]]>;
  if (!reply.ok) throw Object.assign(new Error(reply.error.message), reply.error);
  return reply.data;
}

/** Streaming decode uses a long-lived port named DECODE_PORT. */
export const DECODE_PORT = "tlda-decode";
export type DecodePortIn = { type: "start"; request: DecodeRequest } | { type: "cancel" };
export type DecodePortOut =
  | { type: "event"; event: DecodeEvent }
  | { type: "end" }
  | { type: "error"; error: { code: string; message: string; resetsAt?: string } };
