import type { ReactNode } from "react";
import type { CompanyDetail, PostingDetail, Pulse } from "@tlda/shared";
import { ageBucket } from "../age";
import { useApi } from "../api";
import { Async, Bar, Empty, Loading, PageHead, Section } from "../components/ui";
import { fmtDate, fmtDays, fmtPay, plural } from "../format";
import { useTitle } from "../nav";
import { roleLabel } from "../roles";
import { NotFoundView } from "./NotFound";

export default function Posting({ id }: { id: string }) {
  const detail = useApi<PostingDetail>(`/v1/postings/${id}`);
  useTitle(detail.status === "ok" ? `${detail.data.posting.title} · tl;da` : "Posting · tl;da");
  if (detail.status === "error" && detail.failure.kind === "not_found")
    return <NotFoundView what="posting" />;
  return (
    <Async
      state={detail}
      loading={
        <>
          <PageHead detail title="Posting" />
          <div className="w pt-8">
            <Loading className="h-[calc(var(--tl-space-8)*16)]" label="Loading posting" />
          </div>
        </>
      }
    >
      {(d) => <PostingView d={d} />}
    </Async>
  );
}

const FIELD_NAMES: Record<string, string> = {
  title: "title",
  department: "department",
  location: "location",
  employment_type: "employment type",
  salary: "pay",
};

function changedFields(detail: unknown): string[] {
  const fields = (detail as { fields?: unknown } | null)?.fields;
  return Array.isArray(fields)
    ? fields.filter((f): f is string => typeof f === "string").map((f) => FIELD_NAMES[f] ?? f)
    : [];
}

function previousId(detail: unknown): number | null {
  const v = (detail as { previous_id?: unknown } | null)?.previous_id;
  return typeof v === "number" ? v : null;
}

/** Ashby writes "FullTime" and "PartTime"; other boards already use words. */
export function jobType(raw: string): string {
  return /^(full|part)[\s-]?time$/i.test(raw)
    ? `${raw.slice(0, 4)[0]!.toUpperCase()}${raw.slice(1, 4).toLowerCase()}-time`
    : raw;
}

/** Said only when it adds something: pay we converted to a year, or pay read from the description. */
export function payFootnote(period?: string | null, source?: string | null): string | null {
  const parts = [
    ...(period && period !== "year" ? [`listed per ${period}`] : []),
    ...(source === "parsed" ? ["read from the posting text"] : []),
  ];
  return parts.length ? `Pay ${parts.join(", ")}.` : null;
}

export interface Step {
  key: string;
  at: string;
  /** The dot color: opened (green), closed (rust), reposted (violet) or none. */
  tone: "o" | "c" | "r" | "";
  title: string;
  note?: ReactNode;
}

/** A posting that was already open when tracking began (the API says so; its first-seen date is not its start). */
export function isBaseline(d: PostingDetail): boolean {
  return d.posting.baseline;
}

export function timeline(d: PostingDetail): Step[] {
  const p = d.posting;
  const steps: Step[] = [];
  if (isBaseline(d)) {
    steps.push({
      key: "baseline",
      at: p.first_seen_at,
      tone: "o",
      title: "Already open when tracking began",
      note: p.posted_at ? `Listed by the company on ${fmtDate(p.posted_at)}.` : undefined,
    });
  }
  d.events.forEach((e, i) => {
    const key = `${e.kind}-${i}`;
    switch (e.kind) {
      case "opened":
        steps.push({ key, at: e.at, tone: "o", title: "First seen" });
        break;
      case "reposted": {
        const prev = previousId(e.detail);
        steps.push({
          key,
          at: e.at,
          tone: "r",
          title: "Posted again, same title and location",
          note: (
            <>
              New posting ID. Counted as a repost
              {prev !== null && (
                <>
                  {" "}
                  of <a href={`/posting/${prev}`}>posting {prev}</a>
                </>
              )}
              .
            </>
          ),
        });
        break;
      }
      case "edited": {
        const f = changedFields(e.detail);
        steps.push({
          key,
          at: e.at,
          tone: "",
          title: "Edited",
          note: f.length ? `Changed: ${f.join(", ")}.` : undefined,
        });
        break;
      }
      case "closed":
        steps.push({
          key,
          at: e.at,
          tone: "c",
          title: "Taken down",
          note: "No longer on the board.",
        });
        break;
      case "reopened":
        steps.push({ key, at: e.at, tone: "o", title: "Reopened", note: "Back on the board." });
        break;
    }
  });
  return steps;
}

/** What `days` compare with: this posting and the medians we have. Rows with no number are left out. */
export function comparisons(
  days: number | null,
  company: { name: string; median: number | null },
  market: number | null,
): { label: string; days: number; self?: boolean }[] {
  if (days === null) return [];
  const rows: { label: string; days: number; self?: boolean }[] = [
    { label: "This posting", days, self: true },
  ];
  if (company.median !== null)
    rows.push({ label: `${company.name}, median`, days: Math.round(company.median) });
  if (market !== null) rows.push({ label: "All postings, median", days: Math.round(market) });
  return rows.length > 1 ? rows : [];
}

function PostingView({ d }: { d: PostingDetail }) {
  const p = d.posting;
  const pay = fmtPay(p.salary);
  const steps = timeline(d);
  const safeUrl = /^https?:\/\//i.test(p.url) ? p.url : null;
  const company = useApi<CompanyDetail>(`/v1/companies/${p.company_slug}`);
  const pulse = useApi<Pulse>("/v1/pulse");
  const companyMedian =
    company.status === "ok"
      ? (company.data.series[company.data.series.length - 1]?.median_days_open ?? null)
      : null;
  const marketMedian = pulse.status === "ok" ? (pulse.data.market?.median_days_open ?? null) : null;
  const compare = comparisons(
    p.days_open,
    { name: p.company_name, median: companyMedian },
    marketMedian,
  );
  const compareMax = Math.max(1, ...compare.map((c) => c.days));
  const payNote = pay ? payFootnote(p.salary?.period, p.salary?.source) : null;
  const sub = [
    p.location,
    p.remote === true ? "Remote" : null,
    p.employment_type ? jobType(p.employment_type) : null,
    p.role ? roleLabel(p.role) : null,
  ].filter(Boolean);
  return (
    <>
      <PageHead
        detail
        crumb={
          <>
            <a href="/">Companies</a> / <a href={`/company/${p.company_slug}`}>{p.company_name}</a>
          </>
        }
        title={p.title}
        sub={sub.length ? sub.join(" · ") : undefined}
      >
        <div className="status">
          {p.days_open !== null && (
            <span className={`age ${ageBucket(p.days_open)}`}>
              {p.closed_at ? "Was open " : "Open "}
              {fmtDays(p.days_open)}
            </span>
          )}
          {p.closed_at && <span className="tag nopay">closed {fmtDate(p.closed_at)}</span>}
          {p.repost_count > 0 && <span className="tag re">reposted {p.repost_count}×</span>}
          {pay ? (
            <span className="tag pay">{pay} a year</span>
          ) : (
            <span className="tag nopay">
              {p.pay_checked !== false
                ? "pay not listed"
                : p.closed_at
                  ? "pay not checked"
                  : "pay not checked yet"}
            </span>
          )}
          {safeUrl && (
            <a className="btn sm:ml-auto" href={safeUrl} rel="noopener noreferrer" target="_blank">
              View on {p.company_name}'s job board ↗
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </div>
        {payNote && <p className="fine">{payNote}</p>}
      </PageHead>

      <Section id="timeline-h" title="History" note="What we've seen on the board.">
        {steps.length === 0 ? (
          <Empty>No events are recorded for this posting yet.</Empty>
        ) : (
          <div className="card">
            <ol className="tl">
              {steps.map((s) => (
                <li key={s.key} className={s.tone}>
                  <b>{s.title}</b>
                  <time dateTime={s.at}>{fmtDate(s.at)}</time>
                  {s.note && <p>{s.note}</p>}
                </li>
              ))}
            </ol>
          </div>
        )}
        {!p.closed_at && p.missing_since && (
          <p className="mt-3 text-base text-ink-2 max-w-prose">
            Not on the board at the last check ({fmtDate(p.missing_since)}). It closes after a
            second missed check.
          </p>
        )}
      </Section>

      {compare.length > 0 && (
        <Section id="compare-h" title="Compared with" note="Median time open of open postings.">
          <div className="card scroll">
            <table className="tbl">
              <caption className="sr-only">Days open, compared with medians</caption>
              <tbody>
                {compare.map((c) => (
                  <tr key={c.label}>
                    <td className={c.self ? "" : "dim"}>{c.label}</td>
                    <td style={{ width: "50%" }}>
                      <Bar value={c.days} max={compareMax} tone={ageBucket(c.days)} />
                    </td>
                    <td className="r">{fmtDays(c.days)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {d.repost_chain.length > 1 && (
        <Section
          id="chain-h"
          title="Same role, posted again"
          note={`${plural(d.repost_chain.length, "posting")} with the same title and location.`}
        >
          <div className="card scroll">
            <table className="tbl">
              <caption className="sr-only">Postings in this repost chain, oldest first</caption>
              <tbody>
                {d.repost_chain.map((l) => (
                  <tr key={l.id}>
                    <td>
                      {l.id === p.id ? (
                        <span className="font-medium" aria-current="page">
                          This posting
                        </span>
                      ) : (
                        <a href={`/posting/${l.id}`}>Posting {l.id}</a>
                      )}
                    </td>
                    <td className="dim text-right">
                      First seen {fmtDate(l.first_seen_at)}
                      {l.closed_at ? `, closed ${fmtDate(l.closed_at)}` : ", still open"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </>
  );
}
