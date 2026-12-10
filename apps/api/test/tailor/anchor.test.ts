import { describe, expect, it } from "vitest";
import { anchorBullets, rehydrateBullets, squash } from "../../src/tailor/anchor";

const RESUME = "Backend engineer.\n  Built   queues in Go.\nLed 3 people.";

describe("anchorBullets / rehydrateBullets", () => {
  it("round-trips offsets into the whitespace-normalized resume", () => {
    const a = anchorBullets(
      {
        kind: "bullets",
        bullets: [{ original: "Built queues\nin Go.", rewritten: "r", highlights: ["h"] }],
      },
      RESUME,
    );
    expect(a.dropped).toBe(0);
    expect(a.result.bullets[0]!.original).toBe("Built queues in Go.");
    expect(JSON.stringify(a.stored)).not.toContain("queues");
    expect(rehydrateBullets(a.stored, RESUME)).toEqual(a.result);
    expect(squash(RESUME).slice(a.stored.bullets[0]!.start, a.stored.bullets[0]!.end)).toBe(
      "Built queues in Go.",
    );
  });
  it("drops non-verbatim and empty originals", () => {
    const a = anchorBullets(
      {
        kind: "bullets",
        bullets: [
          { original: "built queues in go.", rewritten: "r", highlights: [] }, // case differs
          { original: "   ", rewritten: "r", highlights: [] },
        ],
      },
      RESUME,
    );
    expect(a.dropped).toBe(2);
    expect(a.stored.bullets).toEqual([]);
  });
  it("treats out-of-range offsets as stale", () => {
    expect(
      rehydrateBullets(
        { kind: "bullets", bullets: [{ start: 0, end: 999, rewritten: "", highlights: [] }] },
        "short",
      ),
    ).toBeNull();
  });
});
