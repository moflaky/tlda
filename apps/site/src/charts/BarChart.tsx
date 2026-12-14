import { fmtInt, fmtShortDate } from "../format";
import { labelIndices, niceMax } from "./scale";
import { useWidth } from "./useWidth";

const H = 160;
const M = { l: 44, r: 12, t: 8, b: 26 };

/** Daily opened (up) and closed (down) counts around a zero line. */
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
              <line x1={M.l} x2={width - M.r} y1={yy} y2={yy} className="stroke-rule" />
              <text
                x={M.l - 8}
                y={yy}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-graphite text-xs tabular-nums"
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
              {u > 0 && <rect x={bx(i)} y={mid - u} width={bw} height={u} className="fill-match" />}
              {dn > 0 && <rect x={bx(i)} y={mid} width={bw} height={dn} className="fill-ink-2" />}
            </g>
          );
        })}
        <line x1={M.l} x2={width - M.r} y1={mid} y2={mid} className="stroke-rule-strong" />
        {labelIndices(days.length, width < 480 ? 3 : 5).map((i, k, all) => (
          <text
            key={i}
            x={M.l + i * slot + slot / 2}
            y={H - 6}
            textAnchor={k === 0 ? "start" : k === all.length - 1 ? "end" : "middle"}
            className="fill-graphite text-xs"
          >
            {fmtShortDate(days[i]!)}
          </text>
        ))}
      </svg>
      <p className="m-0 mt-2 flex gap-4 text-sm text-graphite">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="inline-block w-3 h-3 bg-match" />
          Opened
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="inline-block w-3 h-3 bg-ink-2" />
          Closed
        </span>
      </p>
    </div>
  );
}
