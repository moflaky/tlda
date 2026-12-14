import { fmtMoney } from "../format";

/** Where p25, the median and p75 sit on a shared 0-100 track, zoomed to the range with some air. */
export function rangePositions(p25: number, p50: number, p75: number) {
  const span = p75 - p25 || p75 * 0.1 || 1;
  const lo = Math.max(0, p25 - span * 0.35);
  const hi = p75 + span * 0.35;
  const at = (v: number) => Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100));
  return { p25: at(p25), p50: at(p50), p75: at(p75) };
}

/**
 * Place a low-to-high range and its median on a track that runs from `min` to `max`. Returns the
 * left edge, the right gap (both percent) and the median position, so rows in one table share a scale.
 */
export function spanOn(low: number, median: number, high: number, min: number, max: number) {
  const width = max - min || 1;
  const at = (v: number) => Math.min(100, Math.max(0, ((v - min) / width) * 100));
  return { left: at(low), right: 100 - at(high), med: at(median) };
}

/** The green range bar: a span from low to high with a median marker. Decorative; wrap it with a label. */
export function RangeBar({
  left,
  right,
  med,
  large = false,
  label,
}: {
  left: number;
  right: number;
  med: number;
  large?: boolean;
  /** Read out by screen readers. Leave out when the figures are printed beside the bar. */
  label?: string;
}) {
  return (
    <div
      className={`range ${large ? "lg" : ""}`}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <div className="track" />
      <div className="span" style={{ left: `${left}%`, right: `${right}%` }} />
      <div className="med" style={{ left: `${med}%` }} />
    </div>
  );
}

/**
 * Listed pay as a range: the middle 50% (25th to 75th percentile) as a green bar with the median
 * marked. The three figures are printed under it, and the bar carries the same words as a label.
 */
export function PayRange({
  p25,
  p50,
  p75,
  large = false,
  note,
}: {
  p25: number;
  p50: number;
  p75: number;
  /** The pay checker's big version: taller track, bigger figures. */
  large?: boolean;
  /** One quiet line under the figures. */
  note?: string;
}) {
  const pos = rangePositions(p25, p50, p75);
  const label = `Middle 50 percent from ${fmtMoney(p25)} to ${fmtMoney(p75)}, median ${fmtMoney(p50)}`;
  return (
    <div>
      <RangeBar
        large={large}
        left={pos.p25}
        right={100 - pos.p75}
        med={pos.p50}
        label={large ? undefined : label}
      />
      {large ? (
        <dl aria-label={label} className="big">
          <div>
            <dt>25th percentile</dt>
            <dd>{fmtMoney(p25)}</dd>
          </div>
          <div>
            <dt>Median</dt>
            <dd>{fmtMoney(p50)}</dd>
          </div>
          <div>
            <dt>75th percentile</dt>
            <dd>{fmtMoney(p75)}</dd>
          </div>
        </dl>
      ) : (
        <p className="mono flex justify-between text-sm text-ink-2 mt-1">
          <span>{fmtMoney(p25)}</span>
          <span className="pay-text">{fmtMoney(p50)} median</span>
          <span>{fmtMoney(p75)}</span>
        </p>
      )}
      {note && <p className="text-base text-ink-2 mt-3">{note}</p>}
    </div>
  );
}
