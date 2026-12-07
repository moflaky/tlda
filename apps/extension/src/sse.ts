import type { DecodeEvent } from "@tlda/shared";

interface RawEvent {
  event: string;
  data: string;
}

/**
 * Incremental SSE parser. Feed it text chunks as they arrive; it returns the events
 * completed by that chunk and buffers any partial event until the next call.
 */
export class SseParser {
  private buffer = "";

  push(chunk: string): RawEvent[] {
    this.buffer += chunk;
    const out: RawEvent[] = [];
    // Normalize line endings; a lone trailing "\r" may be half of "\r\n", so hold it back.
    let text = this.buffer.replace(/\r\n/g, "\n");
    let held = "";
    if (text.endsWith("\r")) {
      held = "\r";
      text = text.slice(0, -1);
    }
    text = text.replace(/\r/g, "\n");
    const blocks = text.split("\n\n");
    this.buffer = (blocks.pop() ?? "") + held;
    for (const block of blocks) {
      const ev = parseBlock(block);
      if (ev) out.push(ev);
    }
    return out;
  }
}

function parseBlock(block: string): RawEvent | null {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (line === "" || line.startsWith(":")) continue;
    const i = line.indexOf(":");
    const field = i === -1 ? line : line.slice(0, i);
    let value = i === -1 ? "" : line.slice(i + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }
  return data.length ? { event, data: data.join("\n") } : null;
}

const KNOWN = new Set(["meta", "section", "done", "error"]);

/** Turns a byte stream into typed DecodeEvents. Unknown events and bad JSON are skipped. */
export async function* parseDecodeStream(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<DecodeEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseParser();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      const text = done ? decoder.decode() : decoder.decode(value, { stream: true });
      for (const raw of parser.push(done ? text + "\n\n" : text)) {
        if (!KNOWN.has(raw.event)) continue;
        let data: unknown;
        try {
          data = JSON.parse(raw.data);
        } catch {
          continue;
        }
        yield { event: raw.event, data } as DecodeEvent;
      }
      if (done) return;
    }
  } finally {
    reader.releaseLock();
  }
}
