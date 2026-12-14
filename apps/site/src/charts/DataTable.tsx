import type { ReactNode } from "react";

/** The accessible fallback every chart carries: the same numbers, in a table, behind a disclosure. */
export function DataTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: string[];
  rows: ReactNode[][];
}) {
  return (
    <details className="mt-4">
      <summary className="inline-flex items-center min-h-touch gap-2 text-sm font-semibold text-ink underline underline-offset-4 hover:text-accent-ink">
        Show data
        <span className="sr-only"> for {caption}</span>
      </summary>
      <div
        role="region"
        aria-label={`Data table: ${caption}`}
        tabIndex={0}
        className="mt-2 max-h-[calc(var(--tl-space-8)*10)] overflow-auto border border-rule rounded-control"
      >
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-paper">
            <tr>
              {columns.map((c, i) => (
                <th
                  key={c}
                  scope="col"
                  className={`px-3 py-2 font-mono text-xs uppercase tracking-kicker font-medium text-graphite border-b border-ink ${i === 0 ? "text-left" : "text-right"}`}
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-rule last:border-0">
                {r.map((cell, j) =>
                  j === 0 ? (
                    <th key={j} scope="row" className="px-3 py-2 text-left font-normal text-ink-2">
                      {cell}
                    </th>
                  ) : (
                    <td key={j} className="px-3 py-2 text-right text-ink">
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
