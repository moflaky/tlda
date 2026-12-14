import { fmtInt, fmtShortDate } from "../format";
import { labelIndices, linePath, niceMax, ticks } from "./scale";
import { useWidth } from "./useWidth";

const H = 200;
const M = { l: 44, r: 12, t: 12, b: 26 };

/**
 * One line over a run of days. Hand-rolled SVG; colors come from token classes only.
 * `values` may hold nulls (a gap in the line). Pair it with a <DataTable> inside the same <figure>.
 */
export function LineChart({
  days,
  values,
  summary,
  format = fmtInt,
}: {
  days: string[];
  values: (number | null)[];
  /** Read out by screen readers in place of the picture (the table has the numbers). */
  summary: string;
  format?: (n: number) => string;
}) {
  const [ref, width] = useWidth();
  const nums = values.filter((v): v is number => v !== null);
  const top = niceMax(Math.max(0, ...nums));
  const iw = width - M.l - M.r;
  const ih = H - M.t - M.b;
  const x = (i: number) => M.l + (days.length <= 1 ? iw / 2 : (i / (days.length - 1)) * iw);
  const y = (v: number) => M.t + ih - (v / top) * ih;
  const pts = values.map((v, i) => ({ x: x(i), y: v === null ? null : y(v) }));
  const d = linePath(pts);
  let lastIdx = -1;
  values.forEach((v, i) => {
    if (v !== null) lastIdx = i;
  });
  const first = pts.find((p) => p.y !== null);
  const area =
    d && first && lastIdx >= 0 ? `${d}L${x(lastIdx)} ${M.t + ih}L${first.x} ${M.t + ih}Z` : "";

  return (
    <div ref={ref} className="w-full">
      <svg
        role="img"
        aria-label={summary}
        width={width}
        height={H}
        viewBox={`0 0 ${width} ${H}`}
        className="block max-w-full"
      >
        {ticks(top).map((t) => (
          <g key={t}>
            <line x1={M.l} x2={width - M.r} y1={y(t)} y2={y(t)} className="stroke-rule" />
            <text
              x={M.l - 8}
              y={y(t)}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-graphite text-xs tabular-nums"
            >
              {format(t)}
            </text>
          </g>
        ))}
        {labelIndices(days.length, width < 480 ? 3 : 5).map((i, k, all) => (
          <text
            key={i}
            x={x(i)}
            y={H - 6}
            textAnchor={k === 0 ? "start" : k === all.length - 1 ? "end" : "middle"}
            className="fill-graphite text-xs"
          >
            {fmtShortDate(days[i]!)}
          </text>
        ))}
        {area && <path d={area} className="fill-highlight-soft" />}
        <path
          d={d}
          pathLength={1}
          fill="none"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          className="stroke-ink chart-draw"
        />
        {lastIdx >= 0 && (
          <circle
            cx={x(lastIdx)}
            cy={y(values[lastIdx]!)}
            r={5}
            strokeWidth={2}
            className="fill-highlight stroke-ink"
          />
        )}
      </svg>
    </div>
  );
}
