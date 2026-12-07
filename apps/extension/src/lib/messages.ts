import type { AuthResponse, DecodeEvent, DecodeRequest, MeResponse } from "@tlda/shared";

/** One-shot request/response messages (panel/content → service worker). */
export type Message =
  | { type: "badge:refresh" }
  | { type: "me:get" }
  | { type: "auth:dev"; email: string; pass?: boolean }
  | { type: "auth:signout" }
  | { type: "auth:status" };

export interface ResponseMap {
  "badge:refresh": MeResponse | null;
  "me:get": MeResponse;
  "auth:dev": AuthResponse;
  "auth:signout": null;
  "auth:status": { signedIn: boolean };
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
