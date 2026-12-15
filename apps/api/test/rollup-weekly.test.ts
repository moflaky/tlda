import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ROLE_STATE_EVERY_DAYS, rollup, rollupDay } from "../src/cron";
import { AFTER, seedMarket } from "./helpers/market";
import { createTestDb, testEnv } from "./helpers/db";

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

describe("role_state is rolled up weekly", () => {
  it("every other dimension daily, role_state on the first run and then every 7 days", async () => {
    for (let n = 0; n < 9; n++) await rollup(env, at(n)); // 9 consecutive nightly runs
    const all = await days("all");
    expect(all).toHaveLength(9);
    expect(await days("role")).toEqual(all);
    expect(await days("state")).toEqual(all);
    expect(await days("remote")).toEqual(all);
    const rs = await days("role_state");
    expect(ROLE_STATE_EVERY_DAYS).toBe(7);
    expect(rs).toEqual([all[0], all[7]]); // the first run, then 7 days later
    const last = await db.prepare("SELECT value FROM meta WHERE key = 'role_state_day'").first<{
      value: string;
    }>();
    expect(last!.value).toBe(all[7]);
  });

  it("a catch-up run after a gap rolls role_state up at most once per 7 days it covers", async () => {
    await rollup(env, at(0));
    await rollup(env, at(5)); // days 1..5 caught up in one run
    expect(await days("role_state")).toHaveLength(1);
    await rollup(env, at(8));
    expect((await days("role_state")).length).toBe(2);
  });

  it("rollupDay still rolls every dimension unless told not to", async () => {
    await rollupDay(env, "2026-12-10", { latest: true });
    await rollupDay(env, "2026-12-09", { latest: false, roleState: false });
    expect(await days("role_state")).toEqual(["2026-12-10"]);
    expect(await days("role")).toEqual(["2026-12-09", "2026-12-10"]);
  });
});
