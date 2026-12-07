import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api";
import { createDecodedStore } from "../src/background/decoded";
import { createDecodeSession } from "../src/background/decodePort";
import { memoryKv } from "../src/lib/kv";
import type { DecodePortOut } from "../src/lib/messages";
import { JOB } from "./state/helpers";

const meta = {
  event: "meta",
  data: {
    decodeId: "d1",
    cached: { analysis: false, match: false },
    models: { analysis: "m", match: null },
  },
} as const;
const done = {
  event: "done",
  data: { usage: { used: 1, limit: 5, period: "p", resetsAt: "r" } },
} as const;

function setup(decode: (signal: AbortSignal) => AsyncIterable<unknown>) {
  const posted: DecodePortOut[] = [];
  const busy: Array<[number, boolean]> = [];
  const kv = memoryKv();
  const decoded = createDecodedStore(kv, () => 1);
  const session = createDecodeSession({
    decode: (_r, signal) => decode(signal) as never,
    decoded,
    setPillBusy: (t, b) => busy.push([t, b]),
    post: (m) => posted.push(m),
  });
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return { session, posted, busy, decoded, flush };
}

describe("decode port session", () => {
  it("hides the pill for the tab while streaming and shows it again at the end", async () => {
    const t = setup(async function* () {
      yield meta;
      yield done;
    });
    t.session.onMessage({ type: "start", request: { job: JOB }, tabId: 7 });
    await t.flush();
    expect(t.busy).toEqual([
      [7, true],
      [7, false],
    ]);
    expect(t.posted.map((m) => m.type)).toEqual(["event", "event", "end"]);
    expect(await t.decoded.find(JOB.url)).toMatchObject({ decodeId: "d1" });
  });

  it("clears busy on errors and reports the API code and resetsAt", async () => {
    const t = setup(async function* () {
      yield* [];
      throw new ApiError(503, "free_paused", "paused", "2026-12-08T00:00:00Z");
    });
    t.session.onMessage({ type: "start", request: { job: JOB }, tabId: 3 });
    await t.flush();
    expect(t.busy).toEqual([
      [3, true],
      [3, false],
    ]);
    expect(t.posted).toEqual([
      {
        type: "error",
        error: { code: "free_paused", message: "paused", resetsAt: "2026-12-08T00:00:00Z" },
      },
    ]);
  });

  it("cancel aborts the request, posts nothing more and clears busy", async () => {
    const aborted = vi.fn();
    const t = setup(async function* (signal) {
      yield meta;
      await new Promise<void>((_, rej) =>
        signal.addEventListener("abort", () => {
          aborted();
          rej(new DOMException("a", "AbortError"));
        }),
      );
    });
    t.session.onMessage({ type: "start", request: { job: JOB }, tabId: 5 });
    await t.flush();
    t.session.onMessage({ type: "cancel" });
    await t.flush();
    expect(aborted).toHaveBeenCalled();
    expect(t.busy).toEqual([
      [5, true],
      [5, false],
    ]);
    expect(t.posted.map((m) => m.type)).toEqual(["event"]);
  });

  it("does not touch any tab when the panel was opened from the toolbar", async () => {
    const t = setup(async function* () {
      yield done;
    });
    t.session.onMessage({ type: "start", request: { job: JOB } });
    await t.flush();
    expect(t.busy).toEqual([]);
  });

  it("panel closing mid-stream clears busy", async () => {
    const t = setup(async function* (signal) {
      yield* [];
      await new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("x"))));
    });
    t.session.onMessage({ type: "start", request: { job: JOB }, tabId: 2 });
    await t.flush();
    t.session.dispose();
    expect(t.busy).toEqual([
      [2, true],
      [2, false],
    ]);
  });
});
