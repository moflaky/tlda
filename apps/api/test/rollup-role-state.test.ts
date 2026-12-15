import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ROLE_STATE_EVERY_DAYS, rollup, rollupDay } from "../src/cron";
import { AFTER, seedMarket } from "./helpers/market";
import { createTestDb, testEnv } from "./helpers/db";
import { createApp } from "../src/index";
import { purge } from "../src/cron";

const { db, dispose } = createTestDb();
const env = testEnv(db);
afterAll(() => dispose());
beforeEach(async () => {
  await seedMarket(db);
});

const at = (n: number) => new Date(Date.parse(AFTER) + n * 86_400_000);
const days = async (dimension: string) =>
  (
    await db
      .prepare("SELECT DISTINCT day FROM market_daily WHERE dimension = ? ORDER BY day")
      .bind(dimension)
      .all<{ day: string }>()
  ).results.map((r) => r.day);

describe("role_state is rolled up every other day", () => {
  it("every other dimension daily, role_state on the first run and then every 2 days", async () => {
    for (let n = 0; n < 9; n++) await rollup(env, at(n)); // 9 consecutive nightly runs
    const all = await days("all");
    expect(all).toHaveLength(9);
    expect(await days("role")).toEqual(all);
    expect(await days("state")).toEqual(all);
    expect(await days("remote")).toEqual(all);
    const rs = await days("role_state");
    expect(ROLE_STATE_EVERY_DAYS).toBe(2);
    expect(rs).toEqual([all[0], all[2], all[4], all[6], all[8]]);
    const last = await db.prepare("SELECT value FROM meta WHERE key = 'role_state_day'").first<{
      value: string;
    }>();
    expect(last!.value).toBe(all[8]);
  });

  it("a catch-up run after a gap keeps the same spacing", async () => {
    await rollup(env, at(0));
    await rollup(env, at(5)); // days 1..5 caught up in one run
    const ms = (await days("role_state")).map((d) => Date.parse(d));
    expect(ms.length).toBeGreaterThan(1);
    for (let i = 1; i < ms.length; i++)
      expect(ms[i]! - ms[i - 1]!).toBeGreaterThanOrEqual(ROLE_STATE_EVERY_DAYS * 86_400_000);
  });

  it("rollupDay still rolls every dimension unless told not to", async () => {
    await rollupDay(env, "2026-12-10", { latest: true });
    await rollupDay(env, "2026-12-09", { latest: false, roleState: false });
    expect(await days("role_state")).toEqual(["2026-12-10"]);
    expect(await days("role")).toEqual(["2026-12-09", "2026-12-10"]);
  });
});

describe("/v1/pay on the nights without a role_state rollup", () => {
  it("still answers role + state, role only and state only, with pickers, even after the purge", async () => {
    const app = createApp({ cache: null, limiter: null });
    const pay = async (q: string) =>
      (await (await app.request(`/v1/pay${q}`, {}, env)).json()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    await rollup(env, at(0)); // night 0: every dimension, role_state included
    const first = await pay("?role=software&state=CA");
    expect(first.day).toBe("2026-12-10");
    expect(first.open_count).toBeGreaterThan(0);
    await rollup(env, at(1)); // a night without role_state
    expect(await days("role_state")).toHaveLength(1);
    await purge(env, at(1));
    const both = await pay("?role=software&state=CA");
    expect(both.day).toBe("2026-12-10"); // the latest role_state row, a day old
    expect(both.open_count).toBe(first.open_count);
    expect(both.salary_n).toBe(first.salary_n);
    const role = await pay("?role=software");
    expect(role.day).toBe("2026-12-11"); // role is daily
    expect(role.open_count).toBeGreaterThan(0);
    const state = await pay("?state=CA");
    expect(state.day).toBe("2026-12-11");
    expect(role.options.roles).toContain("software");
    expect(role.options.states).toContain("CA");
    expect(both.options).toEqual(role.options);
  });

  it("lists pickers from the latest day while meta.pay_options does not exist yet", async () => {
    const app = createApp({ cache: null, limiter: null });
    await rollup(env, at(0));
    const stored = (await (await app.request("/v1/pay", {}, env)).json()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    await db.prepare("DELETE FROM meta WHERE key = 'pay_options'").run();
    const derived = (await (await app.request("/v1/pay", {}, env)).json()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(derived.options.roles.length).toBeGreaterThan(0);
    expect(derived.options).toEqual(stored.options);
  });
});
