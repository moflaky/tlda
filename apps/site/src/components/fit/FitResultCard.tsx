import type { FitCompany, FitMode, FitResult, JobFact } from "@tlda/shared";
import { fmtDate, fmtMoney } from "../../format";
import { daysSince, orLabel, skillLabel } from "../../fit";
import { AgePill, Monogram } from "../ui";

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

/** A list of skills: the visitor's own as coral stickers, the rest as quiet outlined tags. */
function Skills({
  label,
  items,
  yours = false,
}: {
  label: string;
  items: readonly string[];
  yours?: boolean;
}) {
  if (items.length === 0) return <span className="fit-none">None</span>;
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

/** One matching posting: what it asks for, split into what you have, what else it asks and extras. */
export function FitResultCard({
  result,
  company,
  now,
  isNew,
  showCountryNote,
  mode = "classes",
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
}) {
  const { entry: e, match } = result;
  const pay = e.p ? payText(e.p) : null;
  const days = daysSince(e.pa ?? e.fs, now);
  const requires = match.misses.map((m) =>
    m.kind === "required" ? skillLabel(m.skill) : orLabel(m.options),
  );
  return (
    <li className="pc rel fit-card">
      <div className="fit-top">
        {company && <Monogram name={company.name} />}
        <div>
          <a className="t stretch" href={`/posting/${e.i}`}>
            {e.t}
          </a>
          <p className="m">
            {company && (
              <>
                <b>{company.name}</b> ·{" "}
              </>
            )}
            {e.l ?? "Location not listed"}
          </p>
        </div>
      </div>
      <div className="tags">
        {isNew && (
          <span className="tag new">
            New<span className="sr-only"> since your last visit</span>
          </span>
        )}
        <AgePill days={days} prefix={e.pa ? "Posted " : "First seen "} />
        {pay && <span className="tag pay">{pay}</span>}
        {e.s.y !== null && <span className="tag">years asked: {e.s.y}+</span>}
        {e.s.f?.map((f) => (
          <span key={f} className="tag">
            {FACT[f]}
          </span>
        ))}
        {e.rp > 0 && <span className="tag re">reposted {e.rp}×</span>}
        {showCountryNote && e.k === "unstated" && <span className="tag">country not stated</span>}
      </div>
      <dl className="fit-facts">
        <div>
          <dt>Yours</dt>
          <dd>
            <Skills label="Yours" items={match.yours.map(skillLabel)} yours />
          </dd>
        </div>
        {requires.length > 0 && (
          <div>
            <dt>{ALSO[mode]}</dt>
            <dd>
              <Skills label={ALSO[mode]} items={requires} />
            </dd>
          </div>
        )}
        {match.others.length > 0 && (
          <div>
            <dt>Also listed</dt>
            <dd>
              <Skills label="Also listed" items={match.others.map(skillLabel)} />
            </dd>
          </div>
        )}
        {match.niceMissing.length > 0 && (
          <div>
            <dt>Nice to have</dt>
            <dd>
              <Skills label="Nice to have" items={match.niceMissing.map(skillLabel)} />
            </dd>
          </div>
        )}
      </dl>
      {/* Only when nothing else is listed either. "Spotted": our skill list is fixed. */}
      {requires.length === 0 && match.others.length === 0 && match.countedMatches > 0 && (
        <p className="fit-all">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
          You cover every skill we spotted it asking for.
        </p>
      )}
      <p className="fit-foot">
        {company?.lc && <span className="fit-checked">Last checked {fmtDate(company.lc)}.</span>}
        {company && (
          <a className="fit-co" href={`/company/${company.slug}`}>
            {company.name} on tl;da
          </a>
        )}
        <a className="fit-co" href={e.u} rel="noopener noreferrer" target="_blank">
          Company board<span className="sr-only"> (opens the job board)</span>
        </a>
      </p>
    </li>
  );
}
