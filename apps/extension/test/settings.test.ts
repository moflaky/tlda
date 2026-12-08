import { describe, expect, it } from "vitest";
import { memoryKv } from "../src/lib/kv";
import {
  DEFAULT_SETTINGS,
  readSettings,
  SETTINGS_KEY,
  writeSettings,
} from "../src/lib/settings";
import { countdown, localTime, longDate } from "../src/sidepanel/parts/time";

describe("settings in chrome.storage.sync", () => {
  it("defaults when neither area has anything", async () => {
    expect(await readSettings(memoryKv(), memoryKv())).toEqual(DEFAULT_SETTINGS);
  });

  it("reads sync first and ignores a stale local copy", async () => {
    const sync = memoryKv();
    const local = memoryKv();
    await sync.set(SETTINGS_KEY, { showPill: false });
    await local.set(SETTINGS_KEY, { showPill: true, autoDecode: true });
    expect(await readSettings(sync, local)).toEqual({ ...DEFAULT_SETTINGS, showPill: false });
    expect(await local.get(SETTINGS_KEY)).toBeDefined(); // untouched: nothing to migrate
  });

  it("migrates the old local copy once: copies to sync, then removes it", async () => {
    const sync = memoryKv();
    const local = memoryKv();
    await local.set(SETTINGS_KEY, { showPill: false, askApplied: false, autoDecode: true });
    const first = await readSettings(sync, local);
    expect(first).toEqual({ showPill: false, askApplied: false, autoDecode: true });
    expect(await sync.get(SETTINGS_KEY)).toEqual(first);
    expect(await local.get(SETTINGS_KEY)).toBeUndefined();
    expect(await readSettings(sync, local)).toEqual(first); // second read comes from sync
  });

  it("keeps the local copy when sync can't be written", async () => {
    const local = memoryKv();
    await local.set(SETTINGS_KEY, { showPill: false });
    const sync = {
      ...memoryKv(),
      set: async () => {
        throw new Error("sync unavailable");
      },
    };
    expect((await readSettings(sync, local)).showPill).toBe(false);
    expect(await local.get(SETTINGS_KEY)).toEqual({ showPill: false });
  });

  it("writes to sync and clears the legacy local key", async () => {
    const sync = memoryKv();
    const local = memoryKv();
    await local.set(SETTINGS_KEY, { showPill: false });
    const next = await writeSettings(sync, { autoDecode: true }, local);
    expect(next).toEqual({ showPill: false, askApplied: true, autoDecode: true });
    expect(await sync.get(SETTINGS_KEY)).toEqual(next);
    expect(await local.get(SETTINGS_KEY)).toBeUndefined();
  });
});

describe("panel time helpers", () => {
  const now = new Date("2026-12-07T12:00:00Z");
  it("countdown formats hours and minutes, rounding up", () => {
    expect(countdown("2026-12-07T18:12:00Z", now)).toBe("6h 12m");
    expect(countdown("2026-12-07T12:45:00Z", now)).toBe("45m");
    expect(countdown("2026-12-07T12:00:10Z", now)).toBe("1m");
  });
  it("countdown is null for the past, missing or invalid", () => {
    expect(countdown("2026-12-07T11:00:00Z", now)).toBeNull();
    expect(countdown(undefined, now)).toBeNull();
    expect(countdown("nope", now)).toBeNull();
  });
  it("longDate and localTime tolerate bad input", () => {
    expect(longDate("2027-02-05T12:00:00Z")).toMatch(/2027/);
    expect(longDate(null)).toBeNull();
    expect(localTime("bad")).toBeNull();
  });
});
