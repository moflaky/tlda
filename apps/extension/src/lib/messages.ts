import type {
  ApplicationStatus,
  AuthResponse,
  DecodeEvent,
  DecodeRequest,
  DecodeResult,
  DecodeSummary,
  FollowUp,
  GhostRisk,
  JobInput,
  MeResponse,
  SetStatusRequest,
  TailorRequest,
  TailorResult,
} from "@tlda/shared";

/** Filters for GET /decodes (SPEC §7). `cursor` continues a previous page. */
export interface DecodeListQuery {
  q?: string;
  status?: ApplicationStatus;
  ghost?: GhostRisk["level"];
  minScore?: number;
  cursor?: string;
}

export interface DecodeListPage {
  items: DecodeSummary[];
  nextCursor: string | null;
}

/** Query string for GET /decodes, without the leading "?". Empty values are left out. */
export function listQueryString(query: DecodeListQuery): string {
  const p = new URLSearchParams();
  if (query.q?.trim()) p.set("q", query.q.trim());
  if (query.status) p.set("status", query.status);
  if (query.ghost) p.set("ghost", query.ghost);
  if (query.minScore !== undefined) p.set("minScore", String(query.minScore));
  if (query.cursor) p.set("cursor", query.cursor);
  return p.toString();
}

/** One-shot request/response messages (panel/content → service worker). */
export type Message =
  | { type: "badge:refresh" }
  | { type: "me:get" }
  /** Panel → worker: PATCH /me (the sharing toggle). Resolves to the fresh MeResponse. */
  | { type: "me:update"; shareOutcomes: boolean }
  | { type: "auth:dev"; email: string; pass?: boolean }
  | { type: "auth:google" }
  | { type: "auth:signout" }
  | { type: "auth:status" }
  /** Panel → worker: DELETE /me. Tokens and the badge are cleared on success. */
  | { type: "account:delete" }
  /** Panel → worker: Pass CSV export. Resolves to the CSV text. */
  | { type: "decodes:export" }
  /** Panel → worker: tracker and result reads/writes. The worker owns token refresh. */
  | { type: "decodes:list"; query: DecodeListQuery }
  | { type: "decodes:get"; id: string }
  /** Panel → worker: DELETE /decodes/:id (history delete). */
  | {
      type: "decodes:delete";
      id: string;
      /** Whose retry list the id is on; the worker clears it once the request is confirmed. */ userId?: string;
    }
  /** Panel → worker: DELETE /decodes (clear all history). Clears the local cache and badge. */
  | { type: "decodes:clear" }
  /** Panel → worker: no content script answered in this tab; inject it if the page is supported. */
  | { type: "content:ensure"; tabId: number }
  | { type: "followups:get" }
  | { type: "status:set"; decodeId: string; req: SetStatusRequest }
  | { type: "demo:get" }
  /** Panel → worker: POST /decodes/:id/tailor (Pass). Without `regenerate` the saved result comes back. */
  | { type: "tailor:run"; decodeId: string; req: TailorRequest }
  /** Panel → worker: start a Pass purchase. Resolves to the Stripe Checkout URL. */
  | { type: "billing:checkout" }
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
  "me:update": MeResponse;
  "auth:dev": AuthResponse;
  "auth:google": AuthResponse;
  "auth:signout": null;
  "auth:status": { signedIn: boolean };
  "account:delete": null;
  "decodes:export": { csv: string };
  "decodes:list": DecodeListPage;
  "decodes:get": DecodeResult;
  "decodes:delete": null;
  "decodes:clear": null;
  "content:ensure": boolean;
  "followups:get": FollowUp[];
  "status:set": DecodeSummary;
  "demo:get": DecodeResult;
  "tailor:run": TailorResult;
  "billing:checkout": { url: string };
  "apply:check": ApplyCheck | null;
  "apply:confirm": DecodeSummary;
  "decode:request": null;
}

/** Worker → content script. */
export type ContentMessage = { type: "pill:busy"; busy: boolean } | JobGet;

/** Panel -> content script (chrome.tabs.sendMessage): "what job is on this page?" Replies JobInput | null. */
export interface JobGet {
  type: "job:get";
}
/** Content script -> panel (chrome.runtime.sendMessage): the detected job changed (null = none). */
export interface JobChanged {
  type: "job:changed";
  job: JobInput | null;
}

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
  | { ok: false; error: { code: string; message: string; resetsAt?: string; status?: number } };

export async function send<M extends Message>(msg: M): Promise<ResponseMap[M["type"]]> {
  const reply = (await chrome.runtime.sendMessage(msg)) as Reply<ResponseMap[M["type"]]>;
  if (!reply.ok) throw Object.assign(new Error(reply.error.message), reply.error);
  return reply.data;
}

/** Streaming decode uses a long-lived port named DECODE_PORT. */
export const DECODE_PORT = "tlda-decode";
export type DecodePortIn =
  | { type: "start"; request: DecodeRequest; /** Tab to send `pill:busy` to. */ tabId?: number }
  | { type: "cancel" };
export type DecodePortOut =
  | { type: "event"; event: DecodeEvent }
  | { type: "end" }
  | { type: "error"; error: { code: string; message: string; resetsAt?: string } };
