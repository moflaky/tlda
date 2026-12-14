import type { ReactNode } from "react";

/** A chart with a visible caption, set like a newspaper figure. Put the <svg> chart and its <DataTable> inside. */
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
    <figure className="m-0 border-t border-ink pt-3">
      <figcaption className="mb-4 flex flex-col gap-1">
        <span className="kicker">Chart</span>
        <span className="display text-xl leading-tight">{title}</span>
        {note && <span className="text-sm text-graphite">{note}</span>}
      </figcaption>
      {children}
    </figure>
  );
}
