import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { applyDevClock } from "../src/lib/devClock";
import { now, setClock } from "../src/lib/clock";
import { createTestDb, testEnv } from "./helpers/db";

afterEach(() => setClock());

describe("applyDevClock", () => {
  it("freezes time with FAKE_NOW when the dev clock is on", () => {
    expect(applyDevClock({ ALLOW_DEV_CLOCK: "true", FAKE_NOW: "2027-01-02T03:04:05Z" })).toBe(true);
    expect(now().toISOString()).toBe("2027-01-02T03:04:05.000Z");
  });

  it("offsets real time with CLOCK_OFFSET_DAYS", () => {
    applyDevClock({ ALLOW_DEV_CLOCK: "true", CLOCK_OFFSET_DAYS: "7" });
    const delta = now().getTime() - Date.now();
    expect(Math.abs(delta - 7 * 86_400_000)).toBeLessThan(5_000);
  });

  it("is inert unless ALLOW_DEV_CLOCK is exactly 'true' (prod)", () => {
    for (const flag of ["false", "", "TRUE", "1"]) {
      expect(applyDevClock({ ALLOW_DEV_CLOCK: flag, FAKE_NOW: "2030-01-01T00:00:00Z" })).toBe(
        false,
      );
      expect(applyDevClock({ ALLOW_DEV_CLOCK: flag, CLOCK_OFFSET_DAYS: "7" })).toBe(false);
    }
    expect(Math.abs(now().getTime() - Date.now())).toBeLessThan(5_000);
  });

  it("ignores malformed values", () => {
    expect(applyDevClock({ ALLOW_DEV_CLOCK: "true", FAKE_NOW: "not a date" })).toBe(false);
    expect(applyDevClock({ ALLOW_DEV_CLOCK: "true", CLOCK_OFFSET_DAYS: "soon" })).toBe(false);
    expect(Math.abs(now().getTime() - Date.now())).toBeLessThan(5_000);
  });
});

describe("dev clock on the Worker", () => {
  it("/v1/health reports the faked time when enabled", async () => {
    const env = {
      ...testEnv(createTestDb().db),
      ALLOW_DEV_CLOCK: "true",
      FAKE_NOW: "2027-03-04T05:06:07Z",
    };
    const res = await createApp().request("/v1/health", {}, env);
    expect((await res.json()) as { time: string }).toMatchObject({
      time: "2027-03-04T05:06:07.000Z",
    });
  });

  it("does not fake time when ALLOW_DEV_CLOCK is false", async () => {
    const env = {
      ...testEnv(createTestDb().db),
      ALLOW_DEV_CLOCK: "false",
      FAKE_NOW: "2027-03-04T05:06:07Z",
    };
    const res = await createApp().request("/v1/health", {}, env);
    const { time } = (await res.json()) as { time: string };
    expect(Math.abs(Date.parse(time) - Date.now())).toBeLessThan(5_000);
  });
});
