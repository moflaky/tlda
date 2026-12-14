import type { ReactNode } from "react";
import type { PostingDetail } from "@tlda/shared";
import { useApi } from "../api";
import {
  Async,
  Empty,
  Eyebrow,
  Loading,
  PAGE,
  SectionHeading,
  Stat,
  StatGrid,
} from "../components/ui";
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
    <div className={`${PAGE} pt-8 md:pt-12 flex flex-col gap-12`}>
      <Async
        state={detail}
        loading={<Loading className="h-[calc(var(--tl-space-8)*24)]" label="Loading posting" />}
      >
        {(d) => <PostingView d={d} />}
      </Async>
    </div>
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

interface Step {
  key: string;
  at: string;
  text: ReactNode;
}

/** A posting that was open before tracking began has no "opened" or "reposted" event. */
export function isBaseline(d: PostingDetail): boolean {
  return !d.events.some((e) => e.kind === "opened" || e.kind === "reposted");
}

export function timeline(d: PostingDetail): Step[] {
  const p = d.posting;
  const steps: Step[] = [];
  if (isBaseline(d)) {
    steps.push({
      key: "baseline",
      at: p.first_seen_at,
      text: (
        <>
          Already open when tracking began on {fmtDate(p.first_seen_at)}
          {p.posted_at ? `; listed by the company on ${fmtDate(p.posted_at)}` : ""}.
        </>
      ),
    });
  }
  d.events.forEach((e, i) => {
    const key = `${e.kind}-${i}`;
    switch (e.kind) {
      case "opened":
        steps.push({ key, at: e.at, text: "First seen on the board." });
        break;
      case "reposted": {
        const prev = previousId(e.detail);
        steps.push({
          key,
          at: e.at,
          text: (
            <>
              First seen on the board, with the same title and location as an earlier posting
              {prev !== null && (
                <>
                  {" "}
                  (
                  <a href={`/posting/${prev}`} className="link">
                    posting {prev}
                  </a>
                  )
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
          text: f.length ? `Edited: ${f.join(", ")} changed.` : "Edited.",
        });
        break;
      }
      case "closed":
        steps.push({ key, at: e.at, text: "Closed: no longer on the board." });
        break;
      case "reopened":
        steps.push({ key, at: e.at, text: "Reopened: back on the board." });
        break;
    }
  });
  return steps;
}

function PostingView({ d }: { d: PostingDetail }) {
  const p = d.posting;
  const pay = fmtPay(p.salary);
  const steps = timeline(d);
  const safeUrl = /^https?:\/\//i.test(p.url) ? p.url : null;
  return (
    <>
      <header className="flex flex-col gap-3">
        <Eyebrow>Posting</Eyebrow>
        <h1 className="m-0 font-display font-bold text-section leading-tight tracking-tight">
          {p.title}
        </h1>
        <p className="m-0 text-ink-2 flex flex-wrap gap-x-4">
          <a href={`/company/${p.company_slug}`} className="link font-semibold">
            {p.company_name}
          </a>
          {p.location && <span>{p.location}</span>}
          {p.remote === true && <span>Remote</span>}
          {p.employment_type && <span>{p.employment_type}</span>}
          {p.role && <span>{roleLabel(p.role)}</span>}
        </p>
        {safeUrl && (
          <a
            href={safeUrl}
            rel="noopener noreferrer"
            target="_blank"
            className="btn-primary self-start mt-2"
          >
            View on the company's site
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </header>

      <StatGrid label="Posting numbers">
        <Stat
          label={p.closed_at ? "Was open" : "Open for"}
          value={fmtDays(p.days_open)}
          hint={p.closed_at ? `Closed ${fmtDate(p.closed_at)}` : "Still on the board"}
        />
        <Stat
          label="Reposted"
          value={p.repost_count > 0 ? `${p.repost_count}×` : "No"}
          hint={
            p.repost_count > 0
              ? `Repeats ${plural(p.repost_count, "earlier posting")}`
              : "No earlier posting matched"
          }
        />
        <Stat
          label="Listed pay"
          value={pay ?? "None"}
          hint={
            pay
              ? `Per year${p.salary?.period && p.salary.period !== "year" ? `, listed per ${p.salary.period}` : ""}${p.salary?.source === "parsed" ? ", read from the text" : ""}`
              : undefined
          }
        />
      </StatGrid>

      <section aria-labelledby="timeline-h">
        <SectionHeading id="timeline-h">Timeline</SectionHeading>
        {steps.length === 0 ? (
          <Empty>Not enough data yet.</Empty>
        ) : (
          <ol className="m-0 p-0 list-none bg-card border border-rule rounded-card divide-y divide-rule">
            {steps.map((s) => (
              <li key={s.key} className="px-5 py-4 flex gap-4 flex-wrap md:flex-nowrap">
                <time
                  dateTime={s.at}
                  className="w-full md:w-[calc(var(--tl-space-8)*5)] shrink-0 text-sm text-graphite tabular-nums"
                >
                  {fmtDate(s.at)}
                </time>
                <span className="text-ink">{s.text}</span>
              </li>
            ))}
          </ol>
        )}
        {!p.closed_at && p.missing_since && (
          <p className="mt-3 mb-0 text-ink-2">
            Not on the board at the last check ({fmtDate(p.missing_since)}). It closes after a
            second missed check.
          </p>
        )}
      </section>

      {d.repost_chain.length > 1 && (
        <section aria-labelledby="chain-h">
          <SectionHeading id="chain-h">Same role, posted again</SectionHeading>
          <ol className="m-0 p-0 list-none bg-card border border-rule rounded-card divide-y divide-rule">
            {d.repost_chain.map((l) => (
              <li key={l.id} className="px-5 py-3 flex justify-between gap-4 flex-wrap">
                {l.id === p.id ? (
                  <span className="font-semibold" aria-current="page">
                    This posting
                  </span>
                ) : (
                  <a href={`/posting/${l.id}`} className="link font-semibold">
                    Posting {l.id}
                  </a>
                )}
                <span className="text-sm text-graphite tabular-nums">
                  First seen {fmtDate(l.first_seen_at)}
                  {l.closed_at ? `, closed ${fmtDate(l.closed_at)}` : ", still open"}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
