import { cx, FOCUS } from "./cx";

export interface UsageMeterProps {
  used: number;
  limit: number;
  /** Defaults to "{used} of {limit} free decodes used today". */
  caption?: string;
  /** Free plan: shows the "Get the Pass" link at the right of the caption row. */
  onGetPass?: () => void;
}

export function UsageMeter({ used, limit, caption, onGetPass }: UsageMeterProps) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const text = caption ?? `${used} of ${limit} free decodes used today`;
  return (
    <div className="flex flex-col gap-2">
      <div
        role="progressbar"
        aria-label="Decodes used today"
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
        aria-valuetext={text}
        className="h-2 overflow-hidden rounded-chip bg-rule"
      >
        <div className="h-2 rounded-chip bg-ink" style={{ width: `${pct}%` }} />
      </div>
      <div className="flex items-center justify-between gap-3 font-ui text-xs text-graphite">
        <span>{text}</span>
        {onGetPass ? (
          <button
            type="button"
            onClick={onGetPass}
            className={cx(
              "inline-flex min-h-touch items-center rounded-control font-semibold text-match",
              FOCUS,
            )}
          >
            Get the Pass
          </button>
        ) : null}
      </div>
    </div>
  );
}
