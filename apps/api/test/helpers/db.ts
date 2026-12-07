import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Env } from "../../src/env";

const MIGRATION = readFileSync(new URL("../../migrations/0001_init.sql", import.meta.url), "utf8");

/**
 * In-memory SQLite (node:sqlite) running the real migration SQL, wrapped in the slice of the D1
 * API the Worker uses: prepare().bind().first()/all()/run(), batch(), exec().
 * Chosen over @cloudflare/vitest-pool-workers / Miniflare: no workerd process, fast, Windows-safe.
 */
export function createTestDb() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  sqlite.exec(MIGRATION);

  const makeStmt = (sql: string, params: SQLInputValue[] = []) => ({
    bind: (...p: unknown[]) => makeStmt(sql, p as SQLInputValue[]),
    first: async (col?: string) => {
      const row = sqlite.prepare(sql).get(...params) as Record<string, unknown> | undefined;
      if (!row) return null;
      return col ? row[col] : row;
    },
    all: async () => ({
      results: sqlite.prepare(sql).all(...params),
      success: true,
      meta: {},
    }),
    run: async () => {
      const r = sqlite.prepare(sql).run(...params);
      return { results: [], success: true, meta: { changes: Number(r.changes) } };
    },
    raw: async () =>
      sqlite
        .prepare(sql)
        .all(...params)
        .map((r) => Object.values(r as object)),
  });

  let batchQueue: Promise<void> = Promise.resolve();
  const db = {
    prepare: (sql: string) => makeStmt(sql),
    exec: async (sql: string) => {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
    // D1 batches are atomic and never interleave; serialize them like the real thing.
    batch: (stmts: ReturnType<typeof makeStmt>[]) => {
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

  return { db, dispose: async () => sqlite.close() };
}

export function testEnv(db: D1Database, over: Partial<Env> = {}): Env {
  return {
    DB: db,
    MODEL_CHEAP: "claude-haiku-5-5",
    MODEL_PREMIUM: "claude-sonnet-5-5",
    FREE_DAILY_BUDGET_MICROS: "2000000",
    PAID_DAILY_BUDGET_MICROS: "15000000",
    ALLOW_DEV_AUTH: "true",
    ANTHROPIC_API_KEY: "test",
    JWT_SECRET: "test-secret-test-secret-test-secret-0123",
    IP_HASH_SALT: "salt",
    ...over,
  };
}
