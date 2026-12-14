import type { PostingSummary } from "@tlda/shared";
import { fmtDate, fmtDays, fmtPay } from "../format";

/**
 * Roles at one company. Two columns on a phone (role, days open); reposts and pay join the
 * role cell as a second line there and get their own columns from the md breakpoint up.
 */
export function PostingsTable({
  items,
  caption,
  closed = false,
}: {
  items: PostingSummary[];
  caption: string;
  closed?: boolean;
}) {
  return (
    <div
      role="region"
      aria-label={`${caption} (scrolls sideways)`}
      tabIndex={0}
      className="overflow-x-auto"
    >
      <table className="w-full text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-ink font-mono text-xs uppercase tracking-kicker text-graphite">
            <th scope="col" className="px-4 py-3 font-medium">
              Role
            </th>
            <th scope="col" className="px-4 py-3 font-medium text-right whitespace-nowrap">
              {closed ? "Was open" : "Days open"}
            </th>
            <th scope="col" className="hidden md:table-cell px-4 py-3 font-medium text-right">
              Reposted
            </th>
            <th scope="col" className="hidden md:table-cell px-4 py-3 font-medium text-right">
              Pay
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((p) => {
            const pay = fmtPay(p.salary);
            const reposted = p.repost_count > 0 ? `${p.repost_count}×` : null;
            return (
              <tr key={p.id} className="border-b border-rule last:border-0 align-top">
                <th scope="row" className="px-4 py-3 font-normal">
                  <a href={`/posting/${p.id}`} className="font-semibold text-ink link">
                    {p.title}
                  </a>
                  <span className="block text-sm text-graphite">
                    {[p.location, closed && p.closed_at ? `Closed ${fmtDate(p.closed_at)}` : null]
                      .filter(Boolean)
                      .join(" · ") || " "}
                  </span>
                  {(reposted || pay) && (
                    <span className="block md:hidden text-sm text-ink-2 tabular-nums">
                      {[reposted && `Reposted ${reposted}`, pay].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </th>
                <td className="px-4 py-3 text-right num text-lg whitespace-nowrap">
                  {fmtDays(p.days_open)}
                </td>
                <td className="hidden md:table-cell px-4 py-3 text-right tabular-nums">
                  {reposted ?? <Dash label="Not reposted" />}
                </td>
                <td className="hidden md:table-cell px-4 py-3 text-right tabular-nums whitespace-nowrap">
                  {pay ?? <Dash label="No pay listed" />}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Dash({ label }: { label: string }) {
  return (
    <>
      <span aria-hidden="true">{"\u2014"}</span>
      <span className="sr-only">{label}</span>
    </>
  );
}
