import type { PostingSummary } from "@tlda/shared";
import { fmtDate, fmtPay } from "../format";
import { postingPayTag } from "../pay";
import { roleLabel } from "../roles";
import { AgePill } from "./ui";

/**
 * Postings at one company as cards: title (the link), where and what team, days open, pay and a
 * reposted tag. Closed postings show when they closed. A pay tag says "not listed" only when the
 * posting's pay was checked; otherwise it says "not checked yet".
 */
export function PostingCards({
  items,
  caption,
  closed = false,
}: {
  items: PostingSummary[];
  caption: string;
  closed?: boolean;
}) {
  return (
    <ul className="pgrid" aria-label={caption}>
      {items.map((p) => {
        const tag = postingPayTag(fmtPay(p.salary), p.pay_checked, closed);
        const where = [p.location, p.role ? roleLabel(p.role) : null].filter(Boolean).join(" · ");
        return (
          <li key={p.id} className="pc rel lift">
            <a className="t stretch" href={`/posting/${p.id}`}>
              {p.title}
            </a>
            {where && <span className="m">{where}</span>}
            <div className="tags">
              <AgePill days={p.days_open} prefix={closed ? "Was open " : ""} />
              {closed && p.closed_at && <span className="tag">closed {fmtDate(p.closed_at)}</span>}
              {!closed && <span className={`tag ${tag.listed ? "pay" : "nopay"}`}>{tag.text}</span>}
              {p.repost_count > 0 && <span className="tag re">reposted {p.repost_count}×</span>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
