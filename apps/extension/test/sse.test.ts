import { describe, expect, it } from "vitest";
import { parseDecodeStream, SseParser } from "../src/sse";

const enc = new TextEncoder();
function stream(chunks: (string | Uint8Array)[]) {
  return new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(typeof ch === "string" ? enc.encode(ch) : ch);
      c.close();
    },
  });
}
async function collect(s: ReadableStream<Uint8Array>) {
  const out = [];
  for await (const e of parseDecodeStream(s)) out.push(e);
  return out;
}

const meta = `event: meta\ndata: {"decodeId":"d1"}\n\n`;
const sec = `event: section\ndata: {"key":"summary","data":{"tldr":"x"}}\n\n`;
const done = `event: done\ndata: {"usage":{"used":1}}\n\n`;

describe("SseParser", () => {
  it("returns several events from one chunk", () => {
    const evs = new SseParser().push(meta + sec + done);
    expect(evs.map((e) => e.event)).toEqual(["meta", "section", "done"]);
  });

  it("buffers an event split mid-field across chunks", () => {
    const p = new SseParser();
    const whole = meta + sec;
    const cut = whole.indexOf("decodeId") + 3;
    expect(p.push(whole.slice(0, cut))).toEqual([]);
    const evs = p.push(whole.slice(cut));
    expect(evs.map((e) => e.event)).toEqual(["meta", "section"]);
    expect(JSON.parse(evs[0]!.data)).toEqual({ decodeId: "d1" });
  });

  it("handles a split between the two newlines and CRLF endings", () => {
    const p = new SseParser();
    expect(p.push("event: done\r\ndata: {}\r\n\r")).toEqual([]);
    expect(p.push("\n")).toHaveLength(1);
  });

  it("joins multi-line data, ignores comments, defaults event to message", () => {
    const evs = new SseParser().push(": ping\n\ndata: a\ndata: b\n\n");
    expect(evs).toEqual([{ event: "message", data: "a\nb" }]);
  });

  it("works one character at a time", () => {
    const p = new SseParser();
    const got = [...(meta + done)].flatMap((ch) => p.push(ch));
    expect(got.map((e) => e.event)).toEqual(["meta", "done"]);
  });
});

describe("parseDecodeStream", () => {
  it("yields typed events across arbitrary chunk boundaries", async () => {
    const all = meta + sec + done;
    const chunks = [all.slice(0, 10), all.slice(10, 70), all.slice(70)];
    const evs = await collect(stream(chunks));
    expect(evs.map((e) => e.event)).toEqual(["meta", "section", "done"]);
  });

  it("does not split multi-byte characters across chunks", async () => {
    const bytes = enc.encode(`event: section\ndata: {"key":"summary","data":"é—✓"}\n\n`);
    const mid = bytes.indexOf(0xc3) + 1; // inside "é"
    const evs = await collect(stream([bytes.slice(0, mid), bytes.slice(mid)]));
    expect((evs[0] as unknown as { data: { data: string } }).data.data).toBe("é—✓");
  });

  it("skips unknown events and malformed JSON, and flushes a final unterminated event", async () => {
    const evs = await collect(
      stream([
        `event: weird\ndata: {}\n\nevent: meta\ndata: {oops\n\nevent: done\ndata: {"usage":{}}`,
      ]),
    );
    expect(evs.map((e) => e.event)).toEqual(["done"]);
  });
});
