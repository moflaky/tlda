import type { PostingSummary } from "@tlda/shared";
import { fmtDate, fmtPay } from "../format";
import { AgePill } from "./ui";

/**
 * Postings at one company: title (with a reposted tag), location, pay and days open. Location is
 * hidden on a phone; the numbers stay. Closed postings swap the pay column for the close date.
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
    <div role="region" aria-label={`${caption} (scrolls sideways)`} tabIndex={0} className="scroll">
      <table className="tbl">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Title</th>
            <th scope="col" className="hide-sm">
              Location
            </th>
            <th scope="col">{closed ? "Closed" : "Pay"}</th>
            <th scope="col" className="r">
              {closed ? "Was open" : "Open"}
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((p) => {
            const pay = fmtPay(p.salary);
            return (
              <tr key={p.id}>
                <td>
                  <a href={`/posting/${p.id}`}>{p.title}</a>
                  {p.repost_count > 0 && (
                    <>
                      {" "}
                      <span className="tag re">reposted {p.repost_count}×</span>
                    </>
                  )}
                </td>
                <td className="dim hide-sm">{p.location ?? "—"}</td>
                <td>
                  {closed ? (
                    <span className="mono text-base text-ink-2">
                      {p.closed_at ? fmtDate(p.closed_at) : "—"}
                    </span>
                  ) : pay ? (
                    <span className="tag pay">{pay}</span>
                  ) : (
                    <span className="tag nopay">
                      {p.pay_checked === false ? "not checked yet" : "not listed"}
                    </span>
                  )}
                </td>
                <td className="r">
                  <AgePill days={p.days_open} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
