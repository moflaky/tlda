import type { Kv } from "../lib/kv";

/** A tracker delete waiting out its undo window (or whose request is unconfirmed): `{ [userId]: ids }`. */
export const PENDING_DELETE_KEY = "tlda.pendingDelete";

type Book = Record<string, string[]>;

/** One queue per storage object: read-modify-write steps run one after another, never interleaved. */
const queues = new WeakMap<Kv, Promise<unknown>>();

function serialized<T>(kv: Kv, step: () => Promise<T>): Promise<T> {
  const run = (queues.get(kv) ?? Promise.resolve()).then(step, step);
  queues.set(
    kv,
    run.catch(() => undefined),
  );
  return run;
}

async function read(kv: Kv): Promise<Book> {
  const raw = await kv.get<unknown>(PENDING_DELETE_KEY);
  if (Array.isArray(raw)) return { "": raw.filter((x): x is string => typeof x === "string") }; // old format: owner unknown, kept, never retried
  return raw && typeof raw === "object" ? { ...(raw as Book) } : {};
}

/** Adds (`add`) or removes `id` for `userId`; other users' ids are never touched. */
export function trackPendingDelete(
  kv: Kv,
  userId: string,
  id: string,
  add: boolean,
): Promise<void> {
  return serialized(kv, async () => {
    const book = await read(kv);
    const ids = (book[userId] ?? []).filter((x) => x !== id);
    if (add) ids.push(id);
    if (ids.length) book[userId] = ids;
    else delete book[userId];
    if (Object.keys(book).length) await kv.set(PENDING_DELETE_KEY, book);
    else await kv.remove(PENDING_DELETE_KEY);
  });
}

/** The ids still to send for this user only. */
export function pendingDeletesFor(kv: Kv, userId: string): Promise<string[]> {
  return serialized(kv, async () => (await read(kv))[userId] ?? []);
}

/** Account deleted: drop that user's ids only. */
export function forgetPendingDeletes(kv: Kv, userId: string): Promise<void> {
  return serialized(kv, async () => {
    const book = await read(kv);
    delete book[userId];
    if (Object.keys(book).length) await kv.set(PENDING_DELETE_KEY, book);
    else await kv.remove(PENDING_DELETE_KEY);
  });
}
