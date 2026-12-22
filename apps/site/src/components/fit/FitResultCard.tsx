import { useId, useState } from "react";
import type { FitCompany, FitMode, FitResult, JobFact } from "@tlda/shared";
import { fmtDate, fmtMoney, plural } from "../../format";
import { daysSince, orLabel, skillLabel } from "../../fit";
import { Monogram } from "../ui";

function payText(p: NonNullable<FitResult["entry"]["p"]>): string | null {
  if (p.lo === null && p.hi === null) return null;
  const lo = p.lo === null ? null : fmtMoney(p.lo, p.cur);
  const hi = p.hi === null ? null : fmtMoney(p.hi, p.cur);
  const range = lo && hi ? (lo === hi ? lo : `${lo}–${hi}`) : (lo ?? hi);
  return `${range} a year`;
}

const FACT: Record<JobFact, string> = {
  clearance: "security clearance",
  uscitizen: "US citizens or US persons",
  nosponsor: "no visa sponsorship",
  sponsor: "sponsors visas",
  oncall: "mentions on-call",
  degree: "asks for a degree",
};

const ALSO: Record<FitMode, string> = {
  classes: "Also requires",
  asks: "Also asks for",
  mentions: "Also mentions",
};

/** A list of skills: the visitor's own tinted with a tick, the rest outlined. Labels, never styled like buttons. */
function Skills({
  label,
  items,
  yours = false,
}: {
  label: string;
  items: readonly string[];
  yours?: boolean;
}) {
  return (
    <ul className="skills" aria-label={label}>
      {items.map((s) => (
        <li key={s} className={yours ? "skill mine" : "skill"}>
          {s}
        </li>
      ))}
    </ul>
  );
}

/** The row's short form of what is missing: "ETL, Claude Code or 2 others, +3 more". */
function shortMisses(misses: FitResult["match"]["misses"]): string {
  const names = misses.slice(0, 2).map((m) => {
    if (m.kind === "required") return skillLabel(m.skill);
    const [first, ...rest] = m.options;
    return rest.length < 2 ? orLabel(m.options) : `${skillLabel(first!)} or ${rest.length} others`;
  });
  const more = misses.length - names.length;
  return names.join(", ") + (more > 0 ? `, +${more} more` : "");
}

/**
 * One matching posting: a row with what decides a click (the job, how the skills line up, pay, age), which opens in
 * place to show everything else.
 */
export function FitResultCard({
  result,
  company,
  now,
  isNew,
  showCountryNote,
  mode = "classes",
  startOpen = false,
}: {
  result: FitResult;
  company: FitCompany | undefined;
  now: number;
  /** First seen after the last visit (spec R9). */
  isNew: boolean;
  /** True when the country filter is on and this posting does not say where it is. */
  showCountryNote: boolean;
  /** How the index groups skills. "asks" words the lists without "required". */
  mode?: FitMode;
  startOpen?: boolean;
}) {
  const { entry: e, match } = result;
  const [open, setOpen] = useState(startOpen);
  const id = useId();
  const pay = e.p ? payText(e.p) : null;
  const days = daysSince(e.pa ?? e.fs, now);
  const missing = match.misses.length;
  const others = match.others.length;
  const facts = [
    ...(e.s.y === null ? [] : [`${e.s.y}+ years asked`]),
    ...(e.s.f ?? []).map((f) => FACT[f]),
    ...(e.rp > 0 ? [`reposted ${e.rp}×`] : []),
    ...(showCountryNote && e.k === "unstated" ? ["country not stated"] : []),
  ];
  const lists = [
    { label: "Yours", items: match.yours.map(skillLabel), yours: true },
    {
      label: ALSO[mode],
      items: match.misses.map((m) =>
        m.kind === "required" ? skillLabel(m.skill) : orLabel(m.options),
      ),
    },
    { label: "Also listed", items: match.others.map(skillLabel) },
    { label: "Nice to have", items: match.niceMissing.map(skillLabel) },
  ].filter((l) => l.items.length > 0);
  const note = [
    ...(missing > 0 ? [`Missing ${shortMisses(match.misses)}`] : []),
    ...(others > 0 ? [`${plural(others, "other")} listed`] : []),
  ].join(" · ");

  return (
    <li className="fit-row">
      <h3>
        <button
          type="button"
          className="fit-sum"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {company && <Monogram name={company.name} size="sm" />}
          <span className="fit-job">
            <span className="t">
              {e.t}
              {isNew && (
                <span className="tag new">
                  New<span className="sr-only"> since your last visit</span>
                </span>
              )}
            </span>
            <span className="m">
              {company && `${company.name} · `}
              {e.l ?? "Location not listed"}
            </span>
          </span>
          <span className="fit-match">
            <span className="fit-meter" aria-hidden="true">
              {match.yours.map((k) => (
                <i key={k} />
              ))}
              {match.misses.map((_, i) => (
                <i key={i} className="gap" />
              ))}
            </span>
            {/* "None missing" only when nothing else is listed either: our skill list is fixed. */}
            <span className={missing + others === 0 ? "n full" : "n"}>
              {match.yours.length} match
              {missing + others === 0 && ", none missing"}
            </span>
            {note && <span className="m">{note}</span>}
          </span>
          <span className="fit-pay">
            {pay ? <span className="n">{pay}</span> : <span className="m">No pay listed</span>}
            <span className="m">
              {e.pa ? "Posted" : "First seen"} {days === 0 ? "today" : `${plural(days, "day")} ago`}
            </span>
          </span>
          <svg className="fit-chev" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </h3>
      <div id={id} className="fit-more" hidden={!open}>
        {open && (
          <>
            <dl className="fit-facts">
              {lists.map((l) => (
                <div key={l.label}>
                  <dt>{l.label}</dt>
                  <dd>
                    <Skills label={l.label} items={l.items} yours={l.yours} />
                  </dd>
                </div>
              ))}
              {facts.length > 0 && (
                <div>
                  <dt>Good to know</dt>
                  <dd className="fit-know">{facts.join(" · ")}</dd>
                </div>
              )}
            </dl>
            <p className="fit-foot">
              <a className="btn fit-open" href={e.u} rel="noopener noreferrer" target="_blank">
                Open on company board
                <span className="sr-only"> (opens the job board)</span>
                <span className="go" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="M6 18L18 6M8 6h10v10" />
                  </svg>
                </span>
              </a>
              <a className="fit-co" href={`/posting/${e.i}`}>
                Posting history
              </a>
              {company && (
                <a className="fit-co" href={`/company/${company.slug}`}>
                  {company.name} on tl;da
                </a>
              )}
              {company?.lc && <span>Last checked {fmtDate(company.lc)}.</span>}
            </p>
          </>
        )}
      </div>
    </li>
  );
}
