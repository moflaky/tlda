import { useState, type ReactNode } from "react";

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
  // The rows are built only once the table is opened: a 90-day chart would add hundreds of nodes to every page view.
  const [open, setOpen] = useState(false);
  return (
    <details className="mt-2" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="link inline-flex items-center min-h-touch gap-2 text-base">
        Show data
        <span className="sr-only"> for {caption}</span>
      </summary>
      {open && (
        <div
          role="region"
          aria-label={`Data table: ${caption}`}
          tabIndex={0}
          className="mt-1 max-h-[calc(var(--tl-space-8)*10)] overflow-auto border border-rule rounded-control"
        >
          <table className="w-full text-base mono">
            <caption className="sr-only">{caption}</caption>
            <thead className="sticky top-0 bg-paper">
              <tr>
                {columns.map((c, i) => (
                  <th
                    key={c}
                    scope="col"
                    className={`px-3 py-2 text-xs font-medium text-ink-3 border-b border-rule ${i === 0 ? "text-left" : "text-right"}`}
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
                      <th
                        key={j}
                        scope="row"
                        className="px-3 py-2 text-left font-normal text-ink-2"
                      >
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
      )}
    </details>
  );
}
