import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { costMicros, LIMITS, PLANS } from "@tlda/shared";
import { guardedModelCall, type GateKind, type GatedCall } from "../../src/gate";
import { HttpError } from "../../src/lib/errors";
import { setClock } from "../../src/lib/clock";
import type { UserRow } from "../../src/env";
import { createTestDb, testEnv } from "../helpers/db";

const T0 = "2026-12-07T10:00:00.000Z";
const MODEL = "claude-haiku-5-5";
const schema = z.object({ ok: z.boolean() });
const req = {
  kind: "analyze_job" as const,
  model: MODEL,
  system: "S",
  user: "U",
  schema,
  temperature: 0,
};
const USAGE = { inputTokens: 1000, cachedInputTokens: 0, outputTokens: 200 };
const COST = costMicros(MODEL, USAGE);

let db: D1Database;
let dispose: () => Promise<void>;
beforeAll(() => ({ db, dispose } = createTestDb()));
afterAll(() => dispose());

const okReply = () =>
  new Response(
    JSON.stringify({
      content: [{ type: "text", text: '{"ok":true}' }],
      usage: { input_tokens: 1000, output_tokens: 200 },
    }),
    { status: 200 },
  );
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  setClock(T0);
  fetchMock = vi.fn(async () => okReply());
  for (const t of ["usage", "rate_buckets", "spend", "users"])
    await db.prepare(`DELETE FROM ${t}`).run();
});
afterEach(() => setClock());

async function mkUser(over: Partial<UserRow> = {}): Promise<UserRow> {
  const u: UserRow = {
    id: "u1",
    email: "u1@example.com",
    pass_expires_at: null,
    share_outcomes: 1,
    flagged: 0,
    created_at: T0,
    ...over,
  };
  await db
    .prepare(
      "INSERT OR IGNORE INTO users (id, email, pass_expires_at, flagged, created_at) VALUES (?,?,?,?,?)",
    )
    .bind(u.id, u.email, u.pass_expires_at, u.flagged, u.created_at)
    .run();
  return u;
}
const pass = () =>
  mkUser({ id: "p1", email: "p@example.com", pass_expires_at: "2027-02-01T00:00:00.000Z" });

const gate = (user: UserRow, over = {}, kind: GateKind = "decode", charge = true) =>
  guardedModelCall(
    { env: testEnv(db, over), fetch: fetchMock as unknown as typeof fetch },
    {
      user,
      kind,
      run: async (call) => ({ result: (await call.model(req)).data, chargeQuota: charge }),
    },
  );

const rejection = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as HttpError;
  }
  throw new Error("expected rejection");
};
const row = (sql: string, ...b: unknown[]) =>
  db
    .prepare(sql)
    .bind(...b)
    .first<Record<string, number>>();
const usageRow = (id = "u1", kind = "decode") =>
  row(
    "SELECT count, cost_micros FROM usage WHERE user_id=? AND kind=? AND period='2026-12-07'",
    id,
    kind,
  );
const spendRow = () => row("SELECT * FROM spend WHERE day='2026-12-07'");

describe("layers block before any model call", () => {
  it("flagged -> 403", async () => {
    const e = await rejection(gate(await mkUser({ flagged: 1 })));
    expect([e.code, e.status]).toEqual(["account_flagged", 403]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await row("SELECT count(*) c FROM rate_buckets")).toEqual({ c: 0 });
  });

  it("per-minute rate limit -> 429", async () => {
    const u = await pass();
    await db
      .prepare("INSERT INTO rate_buckets VALUES ('p1','m:2026-12-07T10:00',?)")
      .bind(LIMITS.ratePerMinute)
      .run();
    const e = await rejection(gate(u));
    expect([e.code, e.status]).toEqual(["rate_limited", 429]);
    expect(e.resetsAt).toBe("2026-12-07T10:01:00.000Z");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("per-hour rate limit -> 429", async () => {
    const u = await pass();
    await db
      .prepare("INSERT INTO rate_buckets VALUES ('p1','h:2026-12-07T10',?)")
      .bind(LIMITS.ratePerHour)
      .run();
    const e = await rejection(gate(u));
    expect([e.code, e.status]).toEqual(["rate_limited", 429]);
    expect(e.resetsAt).toBe("2026-12-07T11:00:00.000Z");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rate limit trips on the 11th call in a minute, with real calls", async () => {
    const u = await pass();
    for (let i = 0; i < LIMITS.ratePerMinute; i++) await gate(u, {}, "tailor", false);
    expect(fetchMock).toHaveBeenCalledTimes(LIMITS.ratePerMinute);
    const e = await rejection(gate(u, {}, "tailor", false));
    expect(e.code).toBe("rate_limited");
    expect(fetchMock).toHaveBeenCalledTimes(LIMITS.ratePerMinute);
  });

  it("quota exhausted -> 402 with resetsAt, 6th free decode blocked", async () => {
    const u = await mkUser();
    for (let i = 0; i < 5; i++) await gate(u);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    const e = await rejection(gate(u));
    expect([e.code, e.status]).toEqual(["quota_exceeded", 402]);
    expect(e.resetsAt).toBe("2026-12-08T00:00:00.000Z");
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect((await usageRow())!.count).toBe(5);
  });

  it("free plan has no tailors -> 402 before any call", async () => {
    const e = await rejection(gate(await mkUser(), {}, "tailor"));
    expect(e.code).toBe("quota_exceeded");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("free breaker -> 503 free_paused with resetsAt; pass users still served", async () => {
    await db.prepare("INSERT INTO spend (day, free_micros) VALUES ('2026-12-07', 50000)").run();
    const env = { FREE_DAILY_BUDGET_MICROS: "50000" };
    const e = await rejection(gate(await mkUser(), env));
    expect([e.code, e.status]).toEqual(["free_paused", 503]);
    expect(e.resetsAt).toBe("2026-12-08T00:00:00.000Z");
    expect(fetchMock).not.toHaveBeenCalled();
    await gate(await pass(), env);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("total breaker -> 503 service_paused for every plan", async () => {
    await db
      .prepare("INSERT INTO spend (day, free_micros, paid_micros) VALUES ('2026-12-07', 100, 900)")
      .run();
    const env = { PAID_DAILY_BUDGET_MICROS: "1000" };
    for (const u of [await mkUser(), await pass()]) {
      const e = await rejection(gate(u, env));
      expect([e.code, e.status]).toEqual(["service_paused", 503]);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("unset or garbage budgets fall back to SPEC defaults", async () => {
    await db.prepare("INSERT INTO spend (day, free_micros) VALUES ('2026-12-07', 1999999)").run();
    await gate(await mkUser(), { FREE_DAILY_BUDGET_MICROS: "abc" });
    await db.prepare("UPDATE spend SET free_micros = 2000000").run();
    const e = await rejection(gate(await mkUser(), { FREE_DAILY_BUDGET_MICROS: undefined }));
    expect(e.code).toBe("free_paused");
  });
});

describe("recording", () => {
  it("free user: spend in free_micros, exact cost, quota charged", async () => {
    await gate(await mkUser());
    expect(await spendRow()).toMatchObject({
      free_micros: COST,
      paid_micros: 0,
      calls: 1,
      cache_hits: 0,
    });
    expect(await usageRow()).toEqual({ count: 1, cost_micros: COST });
    expect(COST).toBeGreaterThan(0);
  });

  it("pass user: spend in paid_micros", async () => {
    await gate(await pass());
    expect(await spendRow()).toMatchObject({ free_micros: 0, paid_micros: COST, calls: 1 });
  });

  it("two calls accumulate", async () => {
    const u = await mkUser();
    await guardedModelCall(
      { env: testEnv(db), fetch: fetchMock as unknown as typeof fetch },
      {
        user: u,
        kind: "decode",
        run: async (call: GatedCall) => {
          await call.model(req);
          await call.model(req);
          return { result: 1, chargeQuota: true };
        },
      },
    );
    expect(await spendRow()).toMatchObject({ free_micros: 2 * COST, calls: 2 });
    expect(await usageRow()).toEqual({ count: 1, cost_micros: 2 * COST });
  });

  it("full cache hit: no model call, quota not charged, cache_hits incremented", async () => {
    const u = await mkUser();
    const out = await guardedModelCall(
      { env: testEnv(db), fetch: fetchMock as unknown as typeof fetch },
      {
        user: u,
        kind: "decode",
        run: async (call) => {
          call.cacheHit();
          call.cacheHit();
          return { result: "cached", chargeQuota: false };
        },
      },
    );
    expect(out).toBe("cached");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await spendRow()).toMatchObject({ free_micros: 0, calls: 0, cache_hits: 2 });
    expect(await usageRow()).toEqual({ count: 0, cost_micros: 0 });
  });

  it("failure after a billed call: spend recorded, quota not charged, error rethrown", async () => {
    fetchMock
      .mockImplementationOnce(
        async () =>
          new Response(
            JSON.stringify({
              content: [{ type: "text", text: "nope" }],
              usage: { input_tokens: 1000, output_tokens: 200 },
            }),
            { status: 200 },
          ),
      )
      .mockImplementationOnce(
        async () =>
          new Response(
            JSON.stringify({
              content: [{ type: "text", text: "still nope" }],
              usage: { input_tokens: 1000, output_tokens: 200 },
            }),
            { status: 200 },
          ),
      );
    const e = await rejection(gate(await mkUser()));
    expect(e.code).toBe("model_error");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const billed = costMicros(MODEL, {
      inputTokens: 2000,
      cachedInputTokens: 0,
      outputTokens: 400,
    });
    expect(await spendRow()).toMatchObject({ free_micros: billed, calls: 1 });
    expect(await usageRow()).toEqual({ count: 0, cost_micros: billed });
  });

  it("callback error after a successful call keeps spend, skips quota", async () => {
    const u = await mkUser();
    const boom = new Error("downstream");
    const p = guardedModelCall(
      { env: testEnv(db), fetch: fetchMock as unknown as typeof fetch },
      {
        user: u,
        kind: "decode",
        run: async (call) => {
          await call.model(req);
          throw boom;
        },
      },
    );
    await expect(p).rejects.toBe(boom);
    expect(await usageRow()).toEqual({ count: 0, cost_micros: COST });
  });

  it("failure with nothing billed records nothing", async () => {
    fetchMock.mockImplementationOnce(async () => new Response("x", { status: 500 }));
    const e = await rejection(gate(await mkUser()));
    expect(e.code).toBe("service_paused");
    expect(await spendRow()).toBeNull();
    expect(await usageRow()).toBeNull();
  });

  it("day rollover at UTC midnight resets quota", async () => {
    const u = await mkUser();
    setClock("2026-12-07T23:59:59.000Z");
    for (let i = 0; i < 5; i++) await gate(u);
    expect((await rejection(gate(u))).code).toBe("quota_exceeded");
    setClock("2026-12-08T00:00:00.000Z");
    await gate(u);
    expect(await row("SELECT count FROM usage WHERE user_id='u1' AND period='2026-12-08'")).toEqual(
      { count: 1 },
    );
    expect(await row("SELECT calls FROM spend WHERE day='2026-12-08'")).toBeTruthy();
  });

  it("batch atomicity: a failing statement leaves nothing partially written", async () => {
    const u = await mkUser();
    // usage insert will violate its FK (user row missing); spend upsert runs first in the batch
    const ghost = { ...u, id: "nobody" };
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // The model was billed, so the user still gets the result; the lost spend is logged.
    await expect(gate(ghost)).resolves.toEqual({ ok: true });
    expect(await spendRow()).toBeNull();
    expect(await row("SELECT count(*) c FROM usage")).toEqual({ c: 0 });
    expect(log).toHaveBeenCalledOnce();
    const entry = JSON.parse(String(log.mock.calls[0]?.[0]));
    expect(entry).toMatchObject({ event: "spend_record_failed", micros: COST, calls: 1 });
    log.mockRestore();
  });

  it("concurrent requests do not lose increments", async () => {
    const u = await pass();
    await Promise.all([1, 2, 3, 4].map(() => gate(u)));
    expect(await usageRow("p1")).toMatchObject({ count: 4 });
    expect(await spendRow()).toMatchObject({ paid_micros: 4 * COST, calls: 4 });
    expect(
      await row(
        "SELECT count FROM rate_buckets WHERE user_id='p1' AND bucket='m:2026-12-07T10:00'",
      ),
    ).toEqual({
      count: 4,
    });
  });
});

describe("layer order and scope", () => {
  it("quota wins over the spend breaker; rate limit wins over quota", async () => {
    const u = await mkUser();
    await db
      .prepare(
        "INSERT INTO usage (user_id, kind, period, count, cost_micros) VALUES ('u1','decode','2026-12-07',?,0)",
      )
      .bind(PLANS.free.decodesPerDay)
      .run();
    await db
      .prepare(
        "INSERT INTO spend (day, free_micros, paid_micros, calls, cache_hits) VALUES ('2026-12-07', 99999999, 99999999, 0, 0)",
      )
      .run();
    expect((await rejection(gate(u))).code).toBe("quota_exceeded");
    await db
      .prepare("UPDATE rate_buckets SET count = ? WHERE user_id = 'u1' AND bucket LIKE 'm:%'")
      .bind(LIMITS.ratePerMinute)
      .run();
    expect((await rejection(gate(u))).code).toBe("rate_limited");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rate limits are per user", async () => {
    const a = await mkUser();
    const b = await pass();
    await db
      .prepare("INSERT INTO rate_buckets VALUES ('u1','m:2026-12-07T10:00',?)")
      .bind(LIMITS.ratePerMinute)
      .run();
    expect((await rejection(gate(a))).code).toBe("rate_limited");
    await expect(gate(b)).resolves.toEqual({ ok: true });
  });

  it("a pass that expired earlier today gets free limits and the free column", async () => {
    const u = await mkUser({ pass_expires_at: "2026-12-07T09:00:00.000Z" });
    await gate(u);
    const s = await spendRow();
    expect(s?.free_micros).toBe(COST);
    expect(s?.paid_micros).toBe(0);
    await db
      .prepare("UPDATE usage SET count = ? WHERE user_id = 'u1'")
      .bind(PLANS.free.decodesPerDay)
      .run();
    expect((await rejection(gate(u))).code).toBe("quota_exceeded");
  });
});
