import { fmtInt, fmtShortDate } from "../format";
import { anchorFor, labelIndices, lastIndex, linePath, niceMax, peakIndex, ticks } from "./scale";
import { useWidth } from "./useWidth";

const H = 190;
const M = { l: 40, r: 16, t: 28, b: 26 };

/**
 * One annotated line over a run of days. Hand-rolled SVG; colors come from token classes only.
 * The latest value is labelled on the line and the peak is called out when it is far enough from it,
 * so there is no legend. `values` may hold nulls (a gap in the line). Pair it with a <DataTable>
 * inside the same <figure>.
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
  const lastIdx = lastIndex(values);
  const peak = peakIndex(values);
  const first = pts.find((p) => p.y !== null);
  // One outline through every known point (bridging gaps), so a gap never leaves a stray wedge of fill.
  const known = pts.filter((p): p is { x: number; y: number } => p.y !== null);
  const area =
    d && first && lastIdx >= 0
      ? `M${known.map((p) => `${p.x} ${p.y}`).join("L")}L${x(lastIdx)} ${M.t + ih}L${first.x} ${M.t + ih}Z`
      : "";
  const lastY = lastIdx >= 0 ? y(values[lastIdx]!) : 0;

  return (
    <div ref={ref} className="w-full">
      <svg
        role="img"
        aria-label={summary}
        width={width}
        height={H}
        viewBox={`0 0 ${width} ${H}`}
        className="chart block max-w-full overflow-visible"
      >
        {ticks(top).map((t) => (
          <g key={t}>
            <line
              x1={M.l}
              x2={width - M.r}
              y1={y(t)}
              y2={y(t)}
              className="stroke-rule"
              strokeDasharray={t === 0 ? undefined : "2 4"}
            />
            <text x={M.l - 8} y={y(t)} textAnchor="end" dominantBaseline="middle">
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
          >
            {fmtShortDate(days[i]!)}
          </text>
        ))}
        {area && <path d={area} className="fill-accent-soft" opacity={0.7} />}
        <path
          d={d}
          pathLength={1}
          fill="none"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          className="stroke-accent chart-draw"
        />
        {peak !== null && (
          <g>
            <circle
              cx={x(peak)}
              cy={y(values[peak]!)}
              r={4}
              strokeWidth={2}
              className="fill-card stroke-accent"
            />
            <text
              x={x(peak)}
              y={y(values[peak]!) - 10}
              textAnchor={anchorFor(x(peak) - M.l, iw)}
              className="fill-ink-2"
            >
              Peak {format(values[peak]!)} · {fmtShortDate(days[peak]!)}
            </text>
          </g>
        )}
        {lastIdx >= 0 && (
          <g>
            <circle cx={x(lastIdx)} cy={lastY} r={4} className="fill-accent" />
            <text
              x={x(lastIdx) - 4}
              y={lastY < M.t + 8 ? lastY + 24 : lastY - 12}
              textAnchor={lastIdx === 0 ? "start" : "end"}
              className="fill-ink"
            >
              {format(values[lastIdx]!)} now
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
