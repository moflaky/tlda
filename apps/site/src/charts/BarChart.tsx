import { fmtInt, fmtShortDate } from "../format";
import { labelIndices, niceMax } from "./scale";
import { useWidth } from "./useWidth";

const H = 180;
const M = { l: 40, r: 16, t: 8, b: 26 };

/**
 * Daily opened (up) and closed (down) counts around a zero line. The two series are named on the
 * chart itself, next to the bars, so there is no separate legend.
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
  const mid = M.t + ih / 2;
  const half = ih / 2;
  const slot = iw / Math.max(1, days.length);
  const bw = Math.max(1, slot - (slot > 4 ? 1.5 : 0.5));
  const bx = (i: number) => M.l + i * slot + (slot - bw) / 2;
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
        className="block max-w-full"
      >
        {[top, 0, -top].map((t) => {
          const yy = mid - (t / top) * half;
          return (
            <g key={t}>
              <line
                x1={M.l}
                x2={width - M.r}
                y1={yy}
                y2={yy}
                className={t === 0 ? "stroke-ink" : "stroke-rule"}
                strokeWidth={t === 0 ? 1.5 : 1}
              />
              <text
                x={M.l - 8}
                y={yy}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-graphite font-mono text-xs tabular-nums"
              >
                {t < 0 ? `−${fmtInt(-t)}` : fmtInt(t)}
              </text>
            </g>
          );
        })}
        {days.map((day, i) => {
          const u = ((up[i] ?? 0) / top) * half;
          const dn = ((down[i] ?? 0) / top) * half;
          return (
            <g key={day}>
              {u > 0 && (
                <rect x={bx(i)} y={mid - u} width={bw} height={u} className="fill-series" />
              )}
              {dn > 0 && (
                <rect x={bx(i)} y={mid} width={bw} height={dn} className="fill-graphite" />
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
            className="fill-graphite font-mono text-xs"
          >
            {fmtShortDate(days[i]!)}
          </text>
        ))}
        {/* Direct labels, haloed with the page color so bars never hide them. */}
        <text
          x={M.l + 6}
          y={M.t + 14}
          className="fill-series-ink text-xs font-semibold"
          stroke="var(--tl-paper)"
          strokeWidth={4}
          paintOrder="stroke"
        >
          Opened {fmtInt(sumUp)}
        </text>
        <text
          x={M.l + 6}
          y={H - M.b - 8}
          className="fill-ink-2 text-xs font-semibold"
          stroke="var(--tl-paper)"
          strokeWidth={4}
          paintOrder="stroke"
        >
          Closed {fmtInt(sumDown)}
        </text>
      </svg>
    </div>
  );
}
