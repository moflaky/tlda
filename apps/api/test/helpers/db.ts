import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { CrawlMessage } from "@tlda/shared";
import type { Env } from "../../src/env";

const MIGRATIONS_DIR = new URL("../../migrations/", import.meta.url);
/** Every migration, in filename order, exactly as wrangler applies them. */
const MIGRATIONS = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(new URL(f, MIGRATIONS_DIR), "utf8"));

/**
 * In-memory SQLite (node:sqlite) running the real migration SQL files, wrapped in the slice of the D1
 * API the Worker uses: prepare().bind().first()/all()/run(), batch(), exec().
 * Chosen over @cloudflare/vitest-pool-workers / Miniflare: no workerd process, fast, Windows-safe.
 */
export function createTestDb() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const sql of MIGRATIONS) sqlite.exec(sql);

  /**
   * D1 binds `?1`-style parameters by number; node:sqlite only does that from an object keyed "?1".
   * Plain `?` statements still bind positionally.
   */
  const args = (sql: string, params: SQLInputValue[]): SQLInputValue[] =>
    /\?\d/.test(sql) && params.length
      ? ([Object.fromEntries(params.map((v, i) => [`?${i + 1}`, v]))] as unknown as SQLInputValue[])
      : params;

  const makeStmt = (sql: string, params: SQLInputValue[] = []) => ({
    bind: (...p: unknown[]) => makeStmt(sql, p as SQLInputValue[]),
    first: async (col?: string) => {
      const row = sqlite.prepare(sql).get(...args(sql, params)) as
        Record<string, unknown> | undefined;
      if (!row) return null;
      return col ? row[col] : row;
    },
    all: async () => ({
      results: sqlite.prepare(sql).all(...args(sql, params)),
      success: true,
      meta: {},
    }),
    run: async () => {
      const r = sqlite.prepare(sql).run(...args(sql, params));
      return { results: [], success: true, meta: { changes: Number(r.changes) } };
    },
    raw: async () =>
      sqlite
        .prepare(sql)
        .all(...args(sql, params))
        .map((r) => Object.values(r as object)),
  });

  /** Statement count of every db.batch() call, in order: tests assert how much a crawl wrote. */
  const batches: number[] = [];
  let batchQueue: Promise<void> = Promise.resolve();
  const db = {
    prepare: (sql: string) => makeStmt(sql),
    exec: async (sql: string) => {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
    // D1 batches are atomic and never interleave; serialize them like the real thing.
    batch: (stmts: ReturnType<typeof makeStmt>[]) => {
      batches.push(stmts.length);
      const run = async () => {
        sqlite.exec("BEGIN");
        try {
          const out = [];
          for (const s of stmts) out.push(await s.run());
          sqlite.exec("COMMIT");
          return out;
        } catch (e) {
          sqlite.exec("ROLLBACK");
          throw e;
        }
      };
      const result = batchQueue.then(run, run);
      batchQueue = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
  } as unknown as D1Database;

  return { db, batches, dispose: async () => sqlite.close() };
}

/** A recording stand-in for the crawl queue producer. */
export function fakeQueue() {
  const sent: CrawlMessage[] = [];
  const queue = {
    send: async (m: CrawlMessage) => void sent.push(m),
    sendBatch: async (ms: { body: CrawlMessage }[]) => void sent.push(...ms.map((m) => m.body)),
  } as unknown as Queue<CrawlMessage>;
  return { queue, sent };
}

export function testEnv(db: D1Database, over: Partial<Env> = {}): Env {
  return { DB: db, CRAWL_QUEUE: fakeQueue().queue, IP_HASH_SALT: "salt", ...over };
}
