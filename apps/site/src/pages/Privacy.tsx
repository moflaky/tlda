import { CONTACT_EMAIL } from "../links";

/** Interim text. Rewritten in I3 when the index has pages to describe. */
export function Privacy() {
  return (
    <article className="mx-auto max-w-prose px-6 py-16 prose-legal">
      <h1 className="m-0 font-display font-bold text-section leading-tight">Privacy policy</h1>
      <p className="text-sm text-graphite">Interim text. Last updated: [date of publication]</p>

      <p>
        tl;da is a free, public index of tech job postings. It has no accounts and takes no
        payments, so it holds no personal data about you.
      </p>

      <h2>Where the data comes from</h2>
      <p>
        The index is built from the public job-board APIs that companies publish through Greenhouse,
        Lever and Ashby. It describes postings and companies, not visitors.
      </p>

      <h2>What this site stores about you</h2>
      <ul>
        <li>The site sets no tracking cookies and runs no analytics or ad scripts.</li>
        <li>
          Our server may keep short-lived request counters, keyed by a salted hash of your IP
          address rather than the address itself, to limit abuse.
        </li>
        <li>
          <b>Cloudflare</b> hosts the site and its database, so it handles requests as our
          infrastructure provider.
        </li>
      </ul>

      <h2>Contact</h2>
      <p>
        Questions or requests: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </article>
  );
}
