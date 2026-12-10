/**
 * Motion helpers (P3-01). Durations here mirror src/motion.css (test/motion.test.ts keeps them
 * equal); they exist only for the few JS timers, e.g. waiting for a leave animation to finish.
 */
export const MOTION_MS = {
  section: 180,
  stagger: 40,
  ring: 600,
  screen: 150,
  chevron: 120,
  pillIn: 160,
  pillOut: 120,
} as const;

/**
 * True when motion should be skipped. Also true when matchMedia is missing (no way to know, so
 * play it safe). Read at the moment of use so a mid-session OS change is honoured.
 */
export function prefersReducedMotion(
  win: Pick<Window, "matchMedia"> | undefined = globalThis.window,
): boolean {
  if (!win || typeof win.matchMedia !== "function") return true;
  return win.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Remembers which things were seen "pending" so only those animate when they arrive. Anything that
 * is already there on its first render (a cache hit, a re-opened screen) never animates. Calls
 * are idempotent per key, so a double render (StrictMode) gives the same answer.
 */
export class ArrivalTracker {
  private pending = new Set<string>();
  private delays = new Map<string, number>();
  private fresh = 0;

  /** Call during render with whether `key` has its content. Returns whether to animate it in. */
  track(key: string, arrived: boolean): boolean {
    if (!arrived) {
      this.pending.add(key);
      this.delays.delete(key);
      return false;
    }
    return this.pending.has(key);
  }

  /**
   * Stagger for things that arrive in the same render: 0, 40, 80 ms ... Fixed once per arrival, so
   * re-renders keep the same value. Call `beginPass()` once at the top of each render.
   */
  delay(key: string): number {
    let d = this.delays.get(key);
    if (d === undefined) {
      d = this.fresh++ * MOTION_MS.stagger;
      this.delays.set(key, d);
    }
    return d;
  }

  beginPass(): void {
    this.fresh = 0;
  }
}

/** Direction of a screen change: back when the new screen is the one we came from. */
export function isBack(
  prev: { screen: string; history: readonly string[] },
  next: { screen: string; history: readonly string[] },
): boolean {
  return (
    next.history.length < prev.history.length &&
    next.screen === prev.history[prev.history.length - 1]
  );
}
