import { describe, expect, it } from "vitest";
import { DecodeResultSchema, GHOST_LEVELS } from "@tlda/shared";
import { createApp } from "../src/index";
import { testEnv } from "./helpers/db";
import demo from "../src/demo/demoDecode.json";

/** A DB that fails the test on any use: the demo must not read or write D1. */
const forbidden = new Proxy(
  {},
  {
    get() {
      throw new Error("demo touched D1");
    },
  },
) as unknown as D1Database;

describe("GET /v1/demo", () => {
  it("the JSON file parses against DecodeResultSchema", () => {
    expect(DecodeResultSchema.safeParse(demo).success).toBe(true);
  });

  it("works signed out, schema-valid, with no D1 access and no model call", async () => {
    let fetched = 0;
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      fetched++;
      throw new Error("network");
    }) as typeof fetch;
    try {
      const res = await createApp().request("/v1/demo", {}, testEnv(forbidden));
      expect(res.status).toBe(200);
      const body = DecodeResultSchema.parse(await res.json());
      expect(fetched).toBe(0);
      expect(body.ghost.level).toBe("medium");
      expect(body.ghost.points).toBeGreaterThanOrEqual(GHOST_LEVELS.medium);
      expect(body.ghost.points).toBeLessThan(GHOST_LEVELS.high);
      expect(body.ghost.signals).toHaveLength(3);
      expect(body.ghost.signals.reduce((n, s) => n + s.points, 0)).toBe(body.ghost.points);
      expect(body.companyStats).toMatchObject({ locked: false, belowThreshold: false });
      expect(body.match).toBeNull();
      expect(JSON.stringify(body)).not.toMatch(/\b(fake|real)\b/i);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe("demo ghost block vs the real scoring", () => {
  it("recomputes to the same keys, points and level with computeGhostRisk", async () => {
    const { computeGhostRisk } = await import("@tlda/shared");
    const d = DecodeResultSchema.parse(demo);
    const g = computeGhostRisk({
      now: new Date(d.ghost.computedAt),
      meta: {
        postedAt: new Date(Date.parse(d.ghost.computedAt) - 41 * 86_400_000).toISOString(),
      } as never,
      analysis: d.analysis,
      careers: d.ghost.careers,
      repostsSeen: 0,
      companyName: d.analysis.job.company,
      companyStats: d.companyStats,
    });
    expect(g.signals.map((s) => [s.key, s.points])).toEqual(
      d.ghost.signals.map((s) => [s.key, s.points]),
    );
    expect(g.points).toBe(d.ghost.points);
    expect(g.level).toBe(d.ghost.level);
  });
});
