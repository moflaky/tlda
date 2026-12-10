import type { DecodeEvent } from "@tlda/shared";

export function encodeEvent(e: DecodeEvent): string {
  return `event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`;
}

export interface EventStream {
  readable: ReadableStream<Uint8Array>;
  emit(e: DecodeEvent): void;
  close(): void;
}

/** Unbounded queue (enqueue never blocks), so the pipeline never waits on a slow client. */
export function createEventStream(): EventStream {
  const enc = new TextEncoder();
  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  let open = true;
  const readable = new ReadableStream<Uint8Array>({
    start(c) {
      ctrl = c;
    },
    cancel() {
      open = false;
    },
  });
  return {
    readable,
    emit(e) {
      if (!open) return;
      try {
        ctrl.enqueue(enc.encode(encodeEvent(e)));
      } catch {
        open = false;
      }
    },
    close() {
      if (!open) return;
      open = false;
      try {
        ctrl.close();
      } catch {
        /* already closed */
      }
    },
  };
}
