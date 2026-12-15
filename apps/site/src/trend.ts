export interface FlowDay {
  open_count: number;
  opened: number;
  closed: number;
}

/**
 * Open postings per day with the companies added along the way taken out. A newly added company brings its
 * whole board at once, which raises `open_count` but is not hiring. Its first postings are never counted in
 * `opened`, so walking back from the latest count by opened and closed leaves only changes we saw happen.
 */
export function likeForLike(series: ReadonlyArray<FlowDay>): number[] {
  const out = series.map((d) => d.open_count);
  for (let i = out.length - 1; i > 0; i--)
    out[i - 1] = Math.max(0, out[i]! - series[i]!.opened + series[i]!.closed);
  return out;
}

/** Percent change from the first day to the last, like for like. Null when there is nothing to compare. */
export function likeForLikeChange(series: ReadonlyArray<FlowDay>): number | null {
  const v = likeForLike(series);
  if (v.length < 2 || v[0]! <= 0) return null;
  return ((v[v.length - 1]! - v[0]!) / v[0]!) * 100;
}
