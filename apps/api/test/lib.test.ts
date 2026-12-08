import { afterEach, describe, expect, it } from "vitest";
import { dayKey, nextUtcMidnight } from "../src/lib/time";
import { planOf } from "../src/lib/plan";
import { now, setClock } from "../src/lib/clock";
import { ulid } from "../src/lib/ids";
import { sha256Hex } from "../src/lib/hash";
import { createApp, runScheduled } from "../src/index";
import { createTestDb, testEnv } from "./helpers/db";

afterEach(() => setClock());

describe("dayKey", () => {
  it("uses UTC at day boundaries", () => {
    expect(dayKey(new Date("2026-12-07T23:59:59.999Z"))).toBe("2026-12-07");
    expect(dayKey(new Date("2026-12-08T00:00:00.000Z"))).toBe("2026-12-08");
  });
  it("ignores local offsets", () => {
    expect(dayKey(new Date("2026-12-07T23:30:00-05:00"))).toBe("2026-12-08");
  });
});

describe("nextUtcMidnight", () => {
  it("is strictly after the input, including exactly at midnight", () => {
    expect(nextUtcMidnight(new Date("2026-12-07T00:00:00.000Z"))).toBe("2026-12-08T00:00:00.000Z");
    expect(nextUtcMidnight(new Date("2026-12-07T23:59:59.999Z"))).toBe("2026-12-08T00:00:00.000Z");
  });
  it("rolls over month and year", () => {
    expect(nextUtcMidnight(new Date("2026-12-31T12:00:00Z"))).toBe("2027-01-01T00:00:00.000Z");
    expect(nextUtcMidnight(new Date("2028-02-28T12:00:00Z"))).toBe("2028-02-29T00:00:00.000Z");
  });
});

describe("planOf", () => {
  const at = new Date("2026-12-07T12:00:00.000Z");
  it("is free with no pass", () => expect(planOf({ pass_expires_at: null }, at)).toBe("free"));
  it("is pass while expiry is in the future", () =>
    expect(planOf({ pass_expires_at: "2026-12-07T12:00:00.001Z" }, at)).toBe("pass"));
  it("is free exactly at expiry", () =>
    expect(planOf({ pass_expires_at: "2026-12-07T12:00:00.000Z" }, at)).toBe("free"));
  it("is free after expiry and on garbage", () => {
    expect(planOf({ pass_expires_at: "2026-12-07T11:59:59.999Z" }, at)).toBe("free");
    expect(planOf({ pass_expires_at: "nope" }, at)).toBe("free");
  });
});

describe("clock", () => {
  it("can be frozen and restored", () => {
    setClock("2030-01-01T00:00:00.000Z");
    expect(now().toISOString()).toBe("2030-01-01T00:00:00.000Z");
    setClock();
    expect(now().getUTCFullYear()).toBeGreaterThanOrEqual(2025);
  });
});

describe("ulid / sha256Hex", () => {
  it("ulid is 26 chars, time-sortable", () => {
    const a = ulid(new Date("2026-01-01T00:00:00Z"));
    const b = ulid(new Date("2026-01-01T00:00:01Z"));
    expect(a).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(a < b).toBe(true);
  });
  it("sha256Hex matches the known vector", async () => {
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("app", () => {
  it("serves /v1/health", async () => {
    setClock("2026-12-07T00:00:00.000Z");
    const res = await createApp().request("/v1/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, time: "2026-12-07T00:00:00.000Z" });
  });
  it("404s with the error shape", async () => {
    const res = await createApp().request("/v1/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_found", message: "Not found" } });
  });
  it("scheduled dispatches known crons without throwing", async () => {
    const ctx = { waitUntil() {} };
    const { db, dispose } = createTestDb(); // the careers cron reads D1
    await runScheduled({ cron: "20 * * * *" }, testEnv(db), ctx);
    await runScheduled({ cron: "0 8 * * *" }, testEnv(db), ctx); // purge
    await runScheduled({ cron: "15 8 * * *" }, testEnv(db), ctx); // report: no URL, skips
    await runScheduled({ cron: "* * * * *" }, testEnv(db), ctx); // unknown: warns
    await dispose();
  });
});
