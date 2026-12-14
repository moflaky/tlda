import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RATE_LIMITS } from "@tlda/shared";
import { checkRateLimit, ipHash } from "../../src/lib/rateLimit";
import { HttpError } from "../../src/lib/errors";
import { createTestDb } from "../helpers/db";

const T0 = new Date("2026-12-07T10:00:30.000Z");
let db: D1Database;
let dispose: () => Promise<void>;
beforeAll(() => ({ db, dispose } = createTestDb()));
afterAll(() => dispose());
beforeEach(async () => {
  await db.prepare("DELETE FROM rate_buckets").run();
});

const hit = async (key: string, at: Date, times: number) => {
  for (let i = 0; i < times; i++) await checkRateLimit(db, key, at);
};
const rejection = async (p: Promise<void>) => {
  try {
    await p;
  } catch (e) {
    return e as HttpError;
  }
  return null;
};

describe("ipHash", () => {
  it("is deterministic, salted, and never the raw address", async () => {
    const a = await ipHash("203.0.113.9", "salt");
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(a).toBe(await ipHash("203.0.113.9", "salt"));
    expect(a).not.toBe(await ipHash("203.0.113.9", "other"));
    expect(a).not.toContain("203");
  });
});

describe("checkRateLimit", () => {
  it("allows up to the per-minute limit, then 429s with the next minute as resetsAt", async () => {
    await hit("k", T0, RATE_LIMITS.perMinute);
    const err = await rejection(checkRateLimit(db, "k", T0));
    expect(err).toBeInstanceOf(HttpError);
    expect(err).toMatchObject({
      code: "rate_limited",
      status: 429,
      resetsAt: "2026-12-07T10:01:00.000Z",
    });
  });

  it("starts a fresh minute bucket", async () => {
    await hit("k", T0, RATE_LIMITS.perMinute);
    await checkRateLimit(db, "k", new Date("2026-12-07T10:01:00.000Z"));
  });

  it("counts keys independently", async () => {
    await hit("a", T0, RATE_LIMITS.perMinute);
    await checkRateLimit(db, "b", T0);
  });

  it("enforces the per-hour limit across minutes", async () => {
    const perMin = RATE_LIMITS.perMinute;
    let used = 0;
    let minute = 0;
    while (used + perMin <= RATE_LIMITS.perHour) {
      await hit("k", new Date(Date.UTC(2026, 11, 7, 10, minute++)), perMin);
      used += perMin;
    }
    const at = new Date(Date.UTC(2026, 11, 7, 10, minute));
    const err = await rejection(hit("k", at, RATE_LIMITS.perHour - used + 1));
    expect(err).toMatchObject({ code: "rate_limited", resetsAt: "2026-12-07T11:00:00.000Z" });
  });
});
