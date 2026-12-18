import type { ReactNode } from "react";

/**
 * A chart with its caption. The section heading already names the chart, so the caption is read by
 * screen readers only. Put the <svg> chart and its <DataTable> inside.
 */
export function ChartFigure({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <figure className="card">
      <figcaption className="sr-only">
        {title}. {note}
      </figcaption>
      {children}
    </figure>
  );
}
