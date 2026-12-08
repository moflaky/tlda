import type { DecodeSummary, FollowUp, JobInput, MeResponse, DecodeEvent } from "@tlda/shared";
import { vi } from "vitest";
import { memoryKv } from "../../src/lib/kv";
import { PENDING_DECODE_KEY, type DecodePortOut, type Message } from "../../src/lib/messages";
import { createAppStore, type AppDeps } from "../../src/state/store";

export const JOB: JobInput = {
  url: "https://boards.greenhouse.io/acme/jobs/1",
  source: "greenhouse",
  title: "Backend Engineer",
  company: "Acme",
  text: "Requirements: five years of backend experience. ".repeat(20),
  meta: {},
};

export const ME: MeResponse = {
  user: {
    id: "u1",
    email: "a@example.com",
    plan: "free",
    passExpiresAt: null,
    shareOutcomes: true,
    contributor: false,
  },
  usage: { used: 1, limit: 5, period: "2026-12-07", resetsAt: "2026-12-08T00:00:00Z" },
  tailorUsage: null,
  followUpsDue: 0,
};

export const summary = (over: Partial<DecodeSummary> = {}): DecodeSummary => ({
  id: "d1",
  title: "Backend Engineer",
  company: "Acme",
  score: 80,
  ghostLevel: "low",
  hasHighFlag: false,
  status: "saved",
  statusUpdatedAt: "2026-12-07T10:00:00Z",
  createdAt: "2026-12-07T10:00:00Z",
  ...over,
});

export const followUp = (over: Partial<FollowUp> = {}): FollowUp => ({
  decodeId: "d1",
  title: "Backend Engineer",
  company: "Acme",
  appliedAt: "2026-11-30T00:00:00Z",
  dayMark: 7,
  ...over,
});

type Handler = (msg: Message) => unknown;

/** A store wired to in-memory storage and a scripted worker. */
export function setup(
  handlers: Partial<Record<Message["type"], Handler>> = {},
  opts: { devAuth?: boolean } = {},
) {
  const local = memoryKv();
  const session = memoryKv();
  const sync = memoryKv();
  const calls: Message[] = [];
  let emit: (m: DecodePortOut) => void = () => undefined;
  const cancel = vi.fn();
  const started = vi.fn();
  const opened: string[] = [];
  const saved: { name: string; text: string; type: string }[] = [];
  const slept: number[] = [];
  const defaults: Partial<Record<Message["type"], Handler>> = {
    "auth:status": () => ({ signedIn: true }),
    "me:get": () => ME,
    "followups:get": () => [],
    "badge:refresh": () => null,
    "decodes:list": () => ({ items: [], nextCursor: null }),
  };
  const deps: AppDeps = {
    send: (async (msg: Message) => {
      calls.push(msg);
      const h = handlers[msg.type] ?? defaults[msg.type];
      if (!h) throw Object.assign(new Error(`unscripted ${msg.type}`), { code: "unknown" });
      return h(msg);
    }) as never,
    startDecode(request, tabId, onMessage) {
      started(request, tabId);
      emit = onMessage;
      return { cancel };
    },
    local,
    session,
    sync,
    now: () => new Date("2026-12-07T12:00:00Z"),
    devAuth: opts.devAuth ?? true,
    openTab: (url) => void opened.push(url),
    saveFile: (name, text, type) => void saved.push({ name, text, type }),
    sleep: async (ms) => void slept.push(ms),
  };
  const app = createAppStore(deps);
  const state = () => app.store.getState();
  return {
    app,
    state,
    local,
    session,
    sync,
    calls,
    cancel,
    started,
    opened,
    saved,
    slept,
    push: (m: DecodePortOut) => emit(m),
    event: (ev: DecodeEvent) => emit({ type: "event", event: ev }),
    leavePending: (job: JobInput | null = JOB, tabId = 7) =>
      session.set(PENDING_DECODE_KEY, { tabId, job }),
  };
}

export const meta = (cached = false): DecodeEvent => ({
  event: "meta",
  data: {
    decodeId: "d1",
    cached: { analysis: cached, match: cached },
    models: { analysis: "m", match: null },
  },
});
