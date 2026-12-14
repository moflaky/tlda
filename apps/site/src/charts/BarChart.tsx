import { fmtInt, fmtShortDate } from "../format";
import { labelIndices, niceMax } from "./scale";
import { useWidth } from "./useWidth";

const H = 170;
const M = { l: 40, r: 16, t: 8, b: 26 };

/**
 * Daily opened and closed counts as pairs of bars rising from one baseline. A legend under the chart
 * prints the totals, so the colors are never the only signal. Pair it with a <DataTable>.
 */
export function BarChart({
  days,
  up,
  down,
  summary,
}: {
  days: string[];
  up: number[];
  down: number[];
  summary: string;
}) {
  const [ref, width] = useWidth();
  const top = niceMax(Math.max(0, ...up, ...down));
  const iw = width - M.l - M.r;
  const ih = H - M.t - M.b;
  const base = M.t + ih;
  const slot = iw / Math.max(1, days.length);
  const bw = Math.max(1, (slot - (slot > 6 ? 2 : 0.5)) / 2);
  const bx = (i: number) => M.l + i * slot + (slot - bw * 2) / 2;
  const sumUp = up.reduce((a, b) => a + b, 0);
  const sumDown = down.reduce((a, b) => a + b, 0);
  return (
    <div ref={ref} className="w-full">
      <svg
        role="img"
        aria-label={summary}
        width={width}
        height={H}
        viewBox={`0 0 ${width} ${H}`}
        className="chart block max-w-full"
      >
        {[top, top / 2, 0].map((t) => {
          const yy = base - (t / top) * ih;
          return (
            <g key={t}>
              <line
                x1={M.l}
                x2={width - M.r}
                y1={yy}
                y2={yy}
                className="stroke-rule"
                strokeDasharray={t === 0 ? undefined : "2 4"}
              />
              <text x={M.l - 8} y={yy} textAnchor="end" dominantBaseline="middle">
                {fmtInt(Math.round(t))}
              </text>
            </g>
          );
        })}
        {days.map((day, i) => {
          const u = ((up[i] ?? 0) / top) * ih;
          const dn = ((down[i] ?? 0) / top) * ih;
          return (
            <g key={day}>
              {u > 0 && (
                <rect
                  x={bx(i)}
                  y={base - u}
                  width={bw}
                  height={u}
                  rx={Math.min(2, bw / 2)}
                  className="fill-up"
                  opacity={0.85}
                />
              )}
              {dn > 0 && (
                <rect
                  x={bx(i) + bw}
                  y={base - dn}
                  width={bw}
                  height={dn}
                  rx={Math.min(2, bw / 2)}
                  className="fill-down"
                  opacity={0.75}
                />
              )}
            </g>
          );
        })}
        {labelIndices(days.length, width < 480 ? 3 : 5).map((i, k, all) => (
          <text
            key={i}
            x={M.l + i * slot + slot / 2}
            y={H - 6}
            textAnchor={k === 0 ? "start" : k === all.length - 1 ? "end" : "middle"}
          >
            {fmtShortDate(days[i]!)}
          </text>
        ))}
      </svg>
      <p className="legend">
        <span>
          <i className="bg-up" aria-hidden="true" />
          Opened · {fmtInt(sumUp)}
        </span>
        <span>
          <i className="bg-down" aria-hidden="true" />
          Closed · {fmtInt(sumDown)}
        </span>
      </p>
    </div>
  );
}
