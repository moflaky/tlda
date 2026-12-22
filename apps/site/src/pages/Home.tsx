import { useRef, type ReactNode } from "react";
import type { Pay, Pulse, PulseMover, Recent, RoleFamily } from "@tlda/shared";
import { useApi } from "../api";
import { CompanySearch } from "../components/CompanySearch";
import { Async, Empty, Loading, Monogram, Section } from "../components/ui";
import {
  fmtAgo,
  fmtDate,
  fmtDays,
  fmtInt,
  fmtMoney,
  fmtNet,
  fmtShortDate,
  plural,
} from "../format";
import { useTitle } from "../nav";
import { ROLE_LABELS } from "../roles";
import { shareWords, wholePct } from "../share";
import { useInView } from "../useInView";

/** The role tiles on the home page. Each links to the pay check for that role. */
const TILE_ROLES: RoleFamily[] = [
  "software",
  "sales",
  "ml_ai",
  "product",
  "data",
  "security",
  "infra",
  "marketing",
];

/** The pay scale every role bar shares, fixed so bars never shift as later tiles load. */
const SCALE = { lo: 5_000_000, hi: 30_000_000 };
const onScale = (minor: number) =>
  Math.min(100, Math.max(0, ((minor - SCALE.lo) / (SCALE.hi - SCALE.lo)) * 100));

const QUICK = [
  { href: "/pay?role=software", label: "Software pay" },
  { href: "/explore?remote=true", label: "Remote jobs" },
  { href: "/leaderboards", label: "Longest open" },
  { href: "/leaderboards?list=most_reposted", label: "Most reposted" },
];

/** Skills a visitor can start from, one tap from the hero. */
const START = [
  { slug: "react", label: "React" },
  { slug: "python", label: "Python" },
  { slug: "sql", label: "SQL" },
];

/** Median pay as a figure for a headline: to the nearest $1,000. */
const roundK = (minor: number) => Math.round(minor / 100_000) * 100_000;

export function Home() {
  useTitle("tl;da — Job Market Index");
  const pulse = useApi<Pulse>("/v1/pulse");
  const p = pulse.status === "ok" ? pulse.data : null;
  return (
    <>
      <div className="hero burst">
        <div className="w">
          <div>
            <h1>Know the job before you apply.</h1>
            <p className="hero-p">
              {p?.ages ? (
                <>
                  We check {fmtInt(p.ages.companies)}{" "}
                  {p.ages.companies === 1 ? "company's job board" : "companies' job boards"} every
                  day. See how long a role has been up, whether it was reposted, and what it pays.
                </>
              ) : (
                <>
                  We check public job boards every day. See how long a role has been up, whether it
                  was reposted, and what it pays.
                </>
              )}
            </p>
            <div className="fit-lead">
              <ul className="stickers tilted" aria-label="Start with a skill">
                {START.map((s) => (
                  <li key={s.slug}>
                    <a href={`/fit?skills=${s.slug}`} className="sticker">
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
              <svg className="scribble" viewBox="860 160 54 68" aria-hidden="true">
                <path d="M898 166C914 200 880 210 870 192C864 174 892 170 890 220M872 204L890 222L906 201" />
              </svg>
            </div>
            <a href="/fit" className="fit-cta">
              <span>
                <strong>Find jobs for your stack</strong>
                <small>
                  Pick your skills. See who is asking for them, and what else they want.
                </small>
              </span>
              <span className="go" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M3 12h17M13 5l7 7-7 7" />
                </svg>
              </span>
            </a>
            <CompanySearch variant="hero" />
            <ul className="quick" aria-label="Quick links">
              {QUICK.map((q) => (
                <li key={q.href}>
                  <a href={q.href}>{q.label}</a>
                </li>
              ))}
            </ul>
          </div>
          <Receipt state={pulse.status} pulse={p} />
        </div>
      </div>

      <Section
        id="roles-h"
        title="Shop by role"
        note={`The tag is the middle posted pay per year. The bar is the middle half, on a ${fmtMoney(SCALE.lo)} to ${fmtMoney(SCALE.hi)} scale.`}
        action={<a href="/pay">All roles →</a>}
      >
        <div className="cats">
          {TILE_ROLES.map((r) => (
            <RoleTile key={r} role={r} />
          ))}
        </div>
      </Section>

      <Async
        state={pulse}
        loading={
          <div className="w">
            <Loading className="h-[calc(var(--tl-space-8)*16)]" label="Loading the numbers" />
          </div>
        }
      >
        {(d) => <PulseSections pulse={d} />}
      </Async>
    </>
  );
}

/** The printed receipt of today's numbers. Held at full height while it loads so nothing moves. */
function Receipt({ state, pulse }: { state: string; pulse: Pulse | null }) {
  if (state === "error" || (pulse && !pulse.market)) return null;
  if (!pulse?.market)
    return (
      <div className="receipt" aria-busy="true">
        <span role="status" className="sr-only">
          Loading today's numbers
        </span>
      </div>
    );
  const m = pulse.market;
  const rows: [string, string][] = [
    ["Open jobs", fmtInt(m.open_count)],
    [`Opened, ${pulse.week.days} days`, `+${fmtInt(pulse.week.opened)}`],
    [`Closed, ${pulse.week.days} days`, `−${fmtInt(pulse.week.closed)}`],
  ];
  if (pulse.ages) rows.push(["Up over a year", fmtInt(pulse.ages.over_year)]);
  if (m.pct_with_salary !== null)
    rows.push(["List pay, of checked", `${wholePct(m.pct_with_salary)}%`]);
  return (
    <section className="receipt" aria-label="Market summary">
      <h2>tl;da market</h2>
      <p className="c">
        {pulse.as_of ? fmtDate(pulse.as_of) : "Today"}
        {pulse.ages && ` · ${plural(pulse.ages.companies, "board")}`}
      </p>
      <hr />
      <dl>
        {rows.map(([k, v]) => (
          <div className="l" key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {(m.salary_p50 !== null || !!pulse.software_salary_p50) && (
        <>
          <hr />
          <dl>
            {m.salary_p50 !== null && (
              <div className="l t">
                <dt>Middle pay</dt>
                <dd>{fmtMoney(roundK(m.salary_p50))}</dd>
              </div>
            )}
            {/* Falsy, not null: a response cached before this field existed has no value at all. */}
            {!!pulse.software_salary_p50 && (
              <div className="l">
                <dt>Software</dt>
                <dd>{fmtMoney(roundK(pulse.software_salary_p50))}</dd>
              </div>
            )}
          </dl>
        </>
      )}
      <hr />
      <p className="c">Facts, not verdicts.</p>
      <div className="code" aria-hidden="true" />
    </section>
  );
}

/**
 * One role as a shop card: its pay on a price tag, the middle half of posted pay as a bar, and the
 * open jobs. Fetched when the tile nears the screen; every line holds its height until then.
 */
function RoleTile({ role }: { role: RoleFamily }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const seen = useInView(ref);
  const pay = useApi<Pay>(seen ? `/v1/pay?role=${role}` : null);
  const d = pay.status === "ok" ? pay.data : null;
  const range =
    d && d.salary_p25 !== null && d.salary_p75 !== null ? [d.salary_p25, d.salary_p75] : null;
  return (
    <a ref={ref} className="cat lift" href={`/pay?role=${role}`}>
      <b>{ROLE_LABELS[role]}</b>
      <span className="jobs">{d && plural(d.open_count, "open job")}</span>
      <span className="price">
        {d && d.salary_p50 !== null && (
          <>
            <span className="ptag">{fmtMoney(roundK(d.salary_p50))}</span>
            <span className="cap">middle posted pay</span>
          </>
        )}
        {d && d.salary_p50 === null && <span className="cap">Too few postings list pay</span>}
        {pay.status === "error" && <span className="cap">The numbers did not load</span>}
      </span>
      <span className="span" aria-hidden="true">
        {range && (
          <i
            style={{
              left: `${onScale(range[0]!)}%`,
              right: `${100 - onScale(range[1]!)}%`,
            }}
          />
        )}
      </span>
      <span className="half">
        {range && (
          <>
            <span className="k">Middle half </span>
            {fmtMoney(roundK(range[0]!))}–{fmtMoney(roundK(range[1]!))}
          </>
        )}
      </span>
      <span className="see">
        Check pay
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 12h17M13 5l7 7-7 7" />
        </svg>
      </span>
    </a>
  );
}

function PulseSections({ pulse }: { pulse: Pulse }) {
  if (!pulse.as_of || !pulse.market) {
    return (
      <div className="w">
        <Empty>
          The first daily summary has not run. Search for a company above to see its open postings.
        </Empty>
      </div>
    );
  }
  const software = pulse.software_salary_p50;
  const middle = software ? software : pulse.market.salary_p50;
  return (
    <>
      <Movers pulse={pulse} />
      <Fresh />
      <Claims pulse={pulse} />
      <div className="sec tight">
        <div className="w">
          <div className="band">
            <div>
              <h2>Got an offer? Check the price.</h2>
              <p>See where it sits against what companies post for the same role and state.</p>
              <a className="btn" href="/pay">
                Open the pay check
              </a>
            </div>
            {middle ? (
              <div>
                <div className="ptag" aria-hidden="true">
                  {fmtMoney(roundK(middle))}
                </div>
                <p>
                  {software ? "Software jobs" : "All jobs"}, middle posted pay, per year.
                  {pulse.market.salary_p25 !== null && pulse.market.salary_p75 !== null && !software
                    ? ` Most ranges: ${fmtMoney(roundK(pulse.market.salary_p25))}–${fmtMoney(roundK(pulse.market.salary_p75))}.`
                    : ""}
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}

function MoverCard({ m, sign }: { m: PulseMover; sign: "up" | "dn" }) {
  return (
    <a className="cc lift" href={`/company/${m.slug}`}>
      <div className="h">
        <Monogram name={m.name} />
        <div>
          <b>{m.name}</b>
          <span>last 30 days</span>
        </div>
      </div>
      <div className="tags">
        <span className={`badge ${sign}`}>{fmtNet(m.net)} net</span>
        <span className="tag">{fmtInt(m.opened)} opened</span>
        <span className="tag">{fmtInt(m.closed)} closed</span>
      </div>
    </a>
  );
}

function Movers({ pulse }: { pulse: Pulse }) {
  const hiring = pulse.hiring.filter((m) => m.net > 0);
  const slowing = pulse.slowing.filter((m) => m.net < 0);
  if (hiring.length === 0 && slowing.length === 0) return null;
  return (
    <>
      {hiring.length > 0 && (
        <Section
          id="adding-h"
          title="Adding roles"
          note="Opened minus closed in the last 30 days."
          action={<a href="/leaderboards?list=fastest_hiring">All companies →</a>}
          tight
        >
          <div className="shelf">
            {hiring.map((m) => (
              <MoverCard key={m.slug} m={m} sign="up" />
            ))}
          </div>
        </Section>
      )}
      {slowing.length > 0 && (
        <Section
          id="slowing-h"
          title="Slowing down"
          note="More roles closed than opened in the last 30 days."
          tight
        >
          <div className="shelf">
            {slowing.map((m) => (
              <MoverCard key={m.slug} m={m} sign="dn" />
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

function Fresh() {
  const recent = useApi<Recent>("/v1/recent");
  if (recent.status !== "ok" || recent.data.opened.length === 0) return null;
  return (
    <Section id="fresh-h" title="Fresh today" note="The newest postings we have seen." tight>
      <div className="shelf fresh-shelf">
        {recent.data.opened.slice(0, 8).map((r) => (
          <a key={r.id} className="pc lift" href={`/posting/${r.id}`}>
            <span className="t">{r.title}</span>
            <span className="m">{r.company_name}</span>
            <div className="tags">
              <span className="age a1">{fmtAgo(r.at)}</span>
            </div>
          </a>
        ))}
      </div>
    </Section>
  );
}

/** One fact in a sentence, with a line of support and the page that has the rest. */
function Claim({
  id,
  claim,
  href,
  link,
  children,
}: {
  id: string;
  claim: ReactNode;
  href: string;
  link: string;
  children?: ReactNode;
}) {
  return (
    <section className="claim" aria-labelledby={id}>
      <h3 id={id}>{claim}</h3>
      <div>
        {children && <p>{children}</p>}
        <a className="more" href={href}>
          {link} →
        </a>
      </div>
    </section>
  );
}

function Claims({ pulse }: { pulse: Pulse }) {
  const recent = useApi<Recent>("/v1/recent");
  const { market: m, ages, week } = pulse;
  if (!m) return null;
  const old = ages ? shareWords(ages.over_90, m.open_count) : null;
  const unlisted = m.pct_with_salary === null ? null : wholePct(100 - m.pct_with_salary);
  const newest = recent.status === "ok" ? recent.data.opened[0] : undefined;
  const any = (old && ages) || (unlisted !== null && unlisted > 0) || week.opened + week.closed > 0;
  if (!any) return null;
  return (
    <Section id="numbers-h" title="What the numbers say" tight>
      <div className="claims">
        {old && ages && (
          <Claim
            id="old-h"
            href="/leaderboards"
            link="See which companies"
            claim={
              <>
                <span className="old-text">{old.text}</span>{" "}
                {old.one ? "open jobs we track has" : "of open jobs we track have"} been up for
                three months or longer.
              </>
            }
          >
            That's <b>{plural(ages.over_90, "job")}</b>.
            {ages.over_year_avg_days !== null && (
              <>
                {" "}
                The ones over a year old were posted <b>{fmtDays(ages.over_year_avg_days)}</b> ago
                on average.
              </>
            )}
          </Claim>
        )}
        {unlisted !== null && unlisted > 0 && (
          <Claim
            id="pay-h"
            href="/pay"
            link="Look up your role and state"
            claim={
              <>
                <span className="pay-text">{unlisted}%</span> of the jobs we checked don't say what
                they pay.
              </>
            }
          >
            {!!pulse.software_salary_p50 && (
              <>
                When software engineering jobs do list it, the typical midpoint is{" "}
                <b>{fmtMoney(roundK(pulse.software_salary_p50))}</b>.
              </>
            )}
          </Claim>
        )}
        {week.opened + week.closed > 0 && (
          <Claim
            id="week-h"
            href="/explore"
            link="See the market"
            claim={
              <>
                <span className="up">{plural(week.opened, "job")}</span> opened and{" "}
                {week.closed === 0 ? "none" : fmtInt(week.closed)} came down{" "}
                {week.since ? `since ${fmtShortDate(week.since)}` : `in the last ${week.days} days`}
                .
              </>
            }
          >
            {newest && (
              <>
                Newest:{" "}
                <a className="link" href={`/posting/${newest.id}`}>
                  {newest.title}
                </a>{" "}
                at {newest.company_name}, {fmtAgo(newest.at)}.
              </>
            )}
          </Claim>
        )}
      </div>
    </Section>
  );
}
