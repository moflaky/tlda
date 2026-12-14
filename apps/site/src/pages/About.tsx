import { PAGE, Eyebrow } from "../components/ui";
import { COMPANY_LIST, SUGGEST_COMPANY } from "../links";
import { useTitle } from "../nav";

export default function About() {
  useTitle("How it works · tl;da");
  return (
    <article className={`${PAGE} max-w-prose pt-8 md:pt-12 prose-legal`}>
      <Eyebrow accent>How it works</Eyebrow>
      <h1 className="mt-3 mb-4 display text-hero leading-[1.04]">How the index is made</h1>
      <p className="text-xl md:text-2xl font-display text-ink leading-snug">
        tl;da (too long; didn’t apply) records what companies post on their own job boards. It shows
        what it saw and when. It does not judge whether a job is genuine.
      </p>

      <h2>Where the data comes from</h2>
      <p>
        Three public job-board APIs: Greenhouse, Lever and Ashby. Nothing is scraped from job sites,
        and nothing needs a login. The companies we follow are listed in{" "}
        <a href={COMPANY_LIST} rel="noopener noreferrer">
          data/companies.json
        </a>
        . To suggest one,{" "}
        <a href={SUGGEST_COMPANY} rel="noopener noreferrer">
          open a GitHub issue
        </a>
        .
      </p>

      <h2>How often it checks</h2>
      <p>
        A background job runs every hour and checks a few boards each time. Every board is checked
        about once a day. A daily summary runs just after midnight UTC. The numbers on the home page
        and charts come from that summary, and the page says which day it covers.
      </p>

      <h2>What the words mean</h2>
      <dl className="m-0">
        <dt className="font-semibold mt-5 pt-3 border-t border-rule">Closed</dt>
        <dd className="m-0 text-ink-2 max-w-prose">
          A posting is closed when it is missing from two checks in a row. A check that fails never
          closes anything.
        </dd>
        <dt className="font-semibold mt-5 pt-3 border-t border-rule">Reposted</dt>
        <dd className="m-0 text-ink-2 max-w-prose">
          A new posting has the same title and location as one that went away within the last 90
          days, or in the same check that the old one disappeared. We link the two. We do not know
          why a company reposts a role.
        </dd>
        <dt className="font-semibold mt-5 pt-3 border-t border-rule">Days open</dt>
        <dd className="m-0 text-ink-2 max-w-prose">
          Whole days from when we first saw the posting to today, or to when it closed.
        </dd>
        <dt className="font-semibold mt-5 pt-3 border-t border-rule">
          Already open when tracking began
        </dt>
        <dd className="m-0 text-ink-2 max-w-prose">
          Postings found on our first check of a company were open before we started watching. We do
          not claim to know when they opened. For those we count days from the date the company
          listed, when it gives one.
        </dd>
        <dt className="font-semibold mt-5 pt-3 border-t border-rule">Edited</dt>
        <dd className="m-0 text-ink-2 max-w-prose">
          The title, department, location, employment type or pay changed. We keep the name of the
          field that changed, not the full text.
        </dd>
      </dl>

      <h2>How pay is read</h2>
      <p>
        We use the structured pay field when a board gives one. Otherwise we look for a pay range in
        the description with fixed rules, not a model. Only US-format amounts are read. Hourly and
        monthly pay is shown as a yearly amount. Pay is shown by role only when at least 3 postings
        at a company list a range, and market percentiles need at least 5.
      </p>

      <h2>What is left out</h2>
      <ul>
        <li>Boards too large to check within the free hosting limits.</li>
        <li>Pay written in non-US formats.</li>
        <li>Companies that use other applicant systems, or no public board.</li>
        <li>Any posting that was closed before we started watching.</li>
      </ul>

      <h2>What this is not</h2>
      <p>
        The index shows dates and counts. A role open for a long time may be hard to fill, paused,
        or simply still open. We do not guess which. Use the facts with your own judgement.
      </p>
    </article>
  );
}
