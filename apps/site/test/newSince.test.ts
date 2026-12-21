import { afterEach, describe, expect, it, vi } from "vitest";
import {
  countNew,
  isNew,
  keyValue,
  LAST_VISIT_KEY,
  parseSince,
  SESSION_SINCE_KEY,
  startVisit,
  type KeyValue,
} from "../src/newSince";

/** An in-memory Storage stand-in. */
function memory(initial: Record<string, string> = {}): KeyValue & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

const NOV_25 = Date.parse("2026-11-25T00:00:00.000Z");
const DEC_21 = Date.parse("2026-12-21T12:00:00.000Z");

describe("startVisit", () => {
  it("first visit: nothing since, and the visit is recorded", () => {
    const local = memory();
    const session = memory();
    expect(startVisit(local, session, DEC_21)).toBeNull();
    expect(local.data[LAST_VISIT_KEY]).toBe(String(DEC_21));
    expect(session.data[SESSION_SINCE_KEY]).toBe("");
  });

  it("return visit: returns the previous visit and moves the stored time on", () => {
    const local = memory({ [LAST_VISIT_KEY]: String(NOV_25) });
    const session = memory();
    expect(startVisit(local, session, DEC_21)).toBe(NOV_25);
    expect(local.data[LAST_VISIT_KEY]).toBe(String(DEC_21));
    expect(session.data[SESSION_SINCE_KEY]).toBe(String(NOV_25));
  });

  it("a reload in the same tab keeps the previous visit for the session", () => {
    const local = memory({ [LAST_VISIT_KEY]: String(NOV_25) });
    const session = memory();
    startVisit(local, session, DEC_21);
    // The stored visit is now DEC_21, but the tab still marks against NOV_25.
    expect(startVisit(local, session, DEC_21 + 60_000)).toBe(NOV_25);
    expect(local.data[LAST_VISIT_KEY]).toBe(String(DEC_21 + 60_000));
  });

  it("a first visit stays a first visit on reload in the same tab", () => {
    const local = memory();
    const session = memory();
    startVisit(local, session, DEC_21);
    expect(startVisit(local, session, DEC_21 + 1)).toBeNull();
  });

  it("with no storage at all, it returns null and does not throw", () => {
    expect(startVisit(null, null, DEC_21)).toBeNull();
  });

  it("with only session storage, it still marks nothing on a first visit", () => {
    const session = memory();
    expect(startVisit(null, session, DEC_21)).toBeNull();
    expect(session.data[SESSION_SINCE_KEY]).toBe("");
  });

  it("a garbled stored time counts as no visit", () => {
    const local = memory({ [LAST_VISIT_KEY]: "yesterday" });
    expect(startVisit(local, memory(), DEC_21)).toBeNull();
  });
});

describe("isNew", () => {
  const seen = (fs: string, fc = false) => ({ fs, fc });

  it("first visit: nothing is new", () => {
    expect(isNew(seen("2026-12-20T00:00:00.000Z"), null)).toBe(false);
  });

  it("return visit: first seen after the last visit is new", () => {
    expect(isNew(seen("2026-12-01T00:00:00.000Z"), NOV_25)).toBe(true);
    expect(isNew(seen("2026-11-20T00:00:00.000Z"), NOV_25)).toBe(false);
  });

  it("first seen exactly at the last visit is not new", () => {
    expect(isNew(seen("2026-11-25T00:00:00.000Z"), NOV_25)).toBe(false);
  });

  it("a posting from the board's first crawl is never new", () => {
    expect(isNew(seen("2026-12-20T00:00:00.000Z", true), NOV_25)).toBe(false);
  });

  it("an unreadable first-seen time is not new", () => {
    expect(isNew(seen("not a date"), NOV_25)).toBe(false);
  });
});

describe("countNew", () => {
  it("counts only the new results, and none on a first visit", () => {
    const results = [
      { entry: { fs: "2026-12-01T00:00:00.000Z", fc: false } },
      { entry: { fs: "2026-11-01T00:00:00.000Z", fc: false } },
      { entry: { fs: "2026-12-02T00:00:00.000Z", fc: true } },
      { entry: { fs: "2026-12-03T00:00:00.000Z", fc: false } },
    ];
    expect(countNew(results, NOV_25)).toBe(2);
    expect(countNew(results, null)).toBe(0);
    expect(countNew([], NOV_25)).toBe(0);
  });
});

describe("parseSince", () => {
  it("accepts a positive ms time and nothing else", () => {
    expect(parseSince(String(NOV_25))).toBe(NOV_25);
    expect(parseSince("")).toBeNull();
    expect(parseSince(null)).toBeNull();
    expect(parseSince("0")).toBeNull();
    expect(parseSince("-5")).toBeNull();
    expect(parseSince("abc")).toBeNull();
  });
});

describe("keyValue", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns null when the storage is missing", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(keyValue("localStorage")).toBeNull();
  });

  it("returns null when reading the storage throws (blocked storage)", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    });
    const kv = keyValue("localStorage");
    expect(kv).not.toBeNull();
    expect(() => kv?.getItem("x")).not.toThrow();
    expect(kv?.getItem("x")).toBeNull();
    expect(() => kv?.setItem("x", "1")).not.toThrow();
  });

  it("wraps a working store", () => {
    const data: Record<string, string> = {};
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => data[k] ?? null,
      setItem: (k: string, v: string) => {
        data[k] = v;
      },
    });
    const kv = keyValue("sessionStorage");
    kv?.setItem("a", "1");
    expect(kv?.getItem("a")).toBe("1");
  });
});
