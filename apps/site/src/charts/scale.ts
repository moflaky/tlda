/**
 * A "nice" upper bound at or above `max`: 1, 2, 4, 5 or 10 times a power of ten (so ticks land on whole
 * numbers). Never below 1.
 */
export function niceMax(max: number): number {
  if (!(max > 0)) return 1;
  if (max <= 4) return Math.ceil(max);
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 4, 5, 10]) if (m * pow >= max) return m * pow;
  return 10 * pow;
}

/** Ticks from 0 to a `niceMax` value in whole-number steps (at most 5 intervals). */
export function ticks(top: number): number[] {
  let count = 4;
  if (top <= 4) count = Math.max(1, Math.round(top));
  else {
    const mant = top / 10 ** Math.floor(Math.log10(top));
    count = mant === 2 || mant === 4 ? 4 : 5;
  }
  return Array.from({ length: count + 1 }, (_, i) => (top / count) * i);
}

export interface Pt {
  x: number;
  y: number | null;
}

const round = (n: number) => Math.round(n * 10) / 10;

/** SVG path for a polyline that breaks at null values. */
export function linePath(points: Pt[]): string {
  let d = "";
  let pen = false;
  for (const p of points) {
    if (p.y === null) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${round(p.x)} ${round(p.y)}`;
    pen = true;
  }
  return d;
}

/** Indices to label on the x axis: first, last and evenly between (at most `max`). */
export function labelIndices(n: number, max: number): number[] {
  if (n <= 0) return [];
  if (n <= max) return Array.from({ length: n }, (_, i) => i);
  return Array.from({ length: max }, (_, i) => Math.round((i * (n - 1)) / (max - 1)));
}

/** Index of the last non-null value, or -1. */
export function lastIndex(values: (number | null)[]): number {
  for (let i = values.length - 1; i >= 0; i--) if (values[i] !== null) return i;
  return -1;
}

/**
 * Which point to call out as the peak: the highest value (first one on a tie), but only when it is
 * above the latest value and far enough from it (at least `gap` of the span) that two labels would
 * not touch. Null otherwise: the latest-value label already says it.
 */
export function peakIndex(values: (number | null)[], gap = 0.15): number | null {
  const last = lastIndex(values);
  if (last < 1) return null;
  let best = -1;
  values.forEach((v, i) => {
    if (v !== null && (best < 0 || v > (values[best] as number))) best = i;
  });
  if (best < 0 || (values[best] as number) <= (values[last] as number)) return null;
  return last - best >= Math.max(2, Math.round((values.length - 1) * gap)) ? best : null;
}

/** Text anchor for a label at `x` so it stays inside a plot spanning [0, width]. */
export function anchorFor(x: number, width: number): "start" | "middle" | "end" {
  if (x < width * 0.22) return "start";
  if (x > width * 0.78) return "end";
  return "middle";
}
