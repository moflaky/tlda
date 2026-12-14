import type { ReactNode } from "react";

/** A chart with a visible caption. Put the <svg> chart and its <DataTable> inside. */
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
    <figure className="m-0 bg-card border border-rule rounded-card p-4 md:p-6">
      <figcaption className="mb-4">
        <span className="block font-display font-bold text-lg leading-tight">{title}</span>
        {note && <span className="block text-sm text-graphite mt-1">{note}</span>}
      </figcaption>
      {children}
    </figure>
  );
}
