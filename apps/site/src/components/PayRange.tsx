import { fmtInt, fmtMoney } from "../format";

/** Where p25, the median and p75 sit on a shared 0-100 track, zoomed to the range with some air. */
export function rangePositions(p25: number, p50: number, p75: number) {
  const span = p75 - p25 || p75 * 0.1 || 1;
  const lo = Math.max(0, p25 - span * 0.35);
  const hi = p75 + span * 0.35;
  const at = (v: number) => Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100));
  return { p25: at(p25), p50: at(p50), p75: at(p75) };
}

/**
 * Listed pay as a range: a bar from the 25th to the 75th percentile with the median marked. The
 * three figures are printed as text beside it, so the picture is decoration.
 */
export function PayRange({
  p25,
  p50,
  p75,
  n,
  large = false,
  note,
}: {
  p25: number;
  p50: number;
  p75: number;
  n: number;
  /** The pay checker's big version: taller track, bigger figures. */
  large?: boolean;
  /** Replaces the default "From N postings" line. */
  note?: string;
}) {
  const pos = rangePositions(p25, p50, p75);
  return (
    <div className="flex flex-col gap-5">
      <div aria-hidden="true" className={`relative ${large ? "h-16" : "h-10"}`}>
        <div className="absolute inset-x-0 top-1/2 h-px bg-rule-strong" />
        <div
          className={`absolute top-1/2 -translate-y-1/2 ${large ? "h-7" : "h-4"} bg-series rounded-chip`}
          style={{ left: `${pos.p25}%`, width: `${pos.p75 - pos.p25}%` }}
        />
        <div
          className={`absolute top-0 ${large ? "h-16" : "h-10"} w-1 -ml-0.5 bg-accent rounded-chip`}
          style={{ left: `${pos.p50}%` }}
        />
      </div>
      <dl className="m-0 grid grid-cols-3 gap-4 border-t border-ink pt-4">
        {(
          [
            ["25th percentile", p25, "text-ink"],
            ["Median", p50, "text-accent"],
            ["75th percentile", p75, "text-ink"],
          ] as const
        ).map(([label, v, tone]) => (
          <div key={label} className="flex flex-col gap-1">
            <dt className="order-2 text-sm text-ink-2">{label}</dt>
            <dd
              className={`order-1 m-0 num ${large ? "text-2xl sm:text-stat" : "text-2xl md:text-3xl"} ${tone}`}
            >
              {fmtMoney(v)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-sm text-graphite">
        {note ?? `From ${fmtInt(n)} postings with a pay range listed. Per year.`}
      </p>
    </div>
  );
}
