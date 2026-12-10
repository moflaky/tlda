import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ArrivalTracker, isBack, MOTION_MS, prefersReducedMotion } from "../src/lib/motion";

const css = readFileSync(join(process.cwd(), "src", "motion.css"), "utf8");

describe("prefersReducedMotion", () => {
  const win = (matches: boolean) => ({ matchMedia: vi.fn(() => ({ matches }) as MediaQueryList) });

  it("is true when the OS asks for reduced motion, false otherwise", () => {
    const reduce = win(true);
    expect(prefersReducedMotion(reduce)).toBe(true);
    expect(reduce.matchMedia).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
    expect(prefersReducedMotion(win(false))).toBe(false);
  });

  it("reads the preference at the moment of use", () => {
    let reduce = false;
    const w = { matchMedia: () => ({ matches: reduce }) as MediaQueryList };
    expect(prefersReducedMotion(w)).toBe(false);
    reduce = true;
    expect(prefersReducedMotion(w)).toBe(true);
  });

  it("plays safe (no motion) when matchMedia is unavailable", () => {
    expect(prefersReducedMotion({} as Window)).toBe(true);
    expect(prefersReducedMotion(undefined)).toBe(true);
  });
});

describe("ArrivalTracker: first appearance only", () => {
  it("animates what was pending and then arrived", () => {
    const t = new ArrivalTracker();
    expect(t.track("ring", false)).toBe(false);
    expect(t.track("ring", true)).toBe(true);
    expect(t.track("ring", true)).toBe(true); // same element keeps its class; the CSS animation does not replay
  });

  it("never animates what was there on the first render (cache hit, reopened result)", () => {
    const t = new ArrivalTracker();
    expect(t.track("ring", true)).toBe(false);
    expect(t.track("ring", true)).toBe(false);
  });

  it("staggers sections that arrive together by 40 ms and keeps each value stable", () => {
    const t = new ArrivalTracker();
    t.beginPass();
    expect(["a", "b", "c"].map((k) => t.delay(k))).toEqual([0, 40, 80]);
    t.beginPass(); // re-render: nothing new, nothing moves
    expect(["a", "b", "c"].map((k) => t.delay(k))).toEqual([0, 40, 80]);
    t.beginPass(); // a later arrival starts again from 0
    expect(t.delay("d")).toBe(0);
  });
});

describe("isBack", () => {
  it("is back only when the new screen is the one we came from", () => {
    expect(
      isBack(
        { screen: "results", history: ["job", "tracker"] },
        { screen: "tracker", history: ["job"] },
      ),
    ).toBe(true);
    expect(isBack({ screen: "job", history: [] }, { screen: "results", history: ["job"] })).toBe(
      false,
    );
    // a reset to a fresh screen is not "back"
    expect(isBack({ screen: "resume", history: ["welcome"] }, { screen: "job", history: [] })).toBe(
      false,
    );
    // history is capped, so a forward move can keep the same length
    expect(isBack({ screen: "a", history: ["x", "y"] }, { screen: "b", history: ["y", "a"] })).toBe(
      false,
    );
  });
});

describe("motion.css", () => {
  const dur = (name: string) => Number(new RegExp(`--tl-dur-${name}:\\s*(\\d+)ms`).exec(css)?.[1]);

  it("keeps the JS timers in step with the CSS durations", () => {
    expect(dur("section")).toBe(MOTION_MS.section);
    expect(dur("stagger")).toBe(MOTION_MS.stagger);
    expect(dur("ring")).toBe(MOTION_MS.ring);
    expect(dur("screen")).toBe(MOTION_MS.screen);
    expect(dur("chevron")).toBe(MOTION_MS.chevron);
    expect(dur("pill-in")).toBe(MOTION_MS.pillIn);
    expect(dur("pill-out")).toBe(MOTION_MS.pillOut);
  });

  it("puts every animation and transition inside prefers-reduced-motion: no-preference", () => {
    const at = css.indexOf("@media (prefers-reduced-motion: no-preference)");
    expect(at).toBeGreaterThan(0);
    const outside = css.slice(0, at);
    expect(outside).not.toMatch(/animation:|transition:|@keyframes/);
  });

  it("animates opacity and transform (plus the ring's stroke-dashoffset) only", () => {
    const props = [...css.matchAll(/^\s+([a-z-]+):[^;]*;/gm)].map((m) => m[1]!);
    const motion = new Set(["opacity", "transform", "stroke-dashoffset"]);
    const inKeyframes = [...css.matchAll(/@keyframes[^{]*\{([\s\S]*?)\n {2}\}/g)].flatMap((m) =>
      [...m[1]!.matchAll(/([a-z-]+):/g)].map((x) => x[1]!),
    );
    expect(inKeyframes.length).toBeGreaterThan(0);
    for (const p of inKeyframes) expect(motion.has(p), p).toBe(true);
    expect(props).not.toContain("width");
    expect(props).not.toContain("height");
  });
});
