import { Eyebrow, PAGE } from "../components/ui";
import { GITHUB_ISSUES } from "../links";
import { useTitle } from "../nav";

export default function Privacy() {
  useTitle("Privacy policy · tl;da");
  return (
    <article className={`${PAGE} max-w-prose pt-8 md:pt-12 prose-legal`}>
      <Eyebrow accent>Legal</Eyebrow>
      <h1 className="mt-3 mb-2 display text-section leading-tight">Privacy policy</h1>
      <p className="text-sm font-mono text-graphite">Last updated 2026-12-13</p>

      <p>
        tl;da is a free, public index of tech job postings. It has no accounts, no payments, no
        cookies, no tracking and no ads. It holds no personal data about you.
      </p>

      <h2>Where the data comes from</h2>
      <p>
        The index is built from the public job-board APIs that companies publish through Greenhouse,
        Lever and Ashby. It describes postings and companies, not visitors.
      </p>

      <h2>What this site stores about you</h2>
      <ul>
        <li>The site sets no cookies and runs no analytics or ad scripts.</li>
        <li>
          Cloudflare hosts the site. Its standard server logs apply, under Cloudflare’s own privacy
          policy.
        </li>
        <li>
          To limit abuse, a request counter is keyed by a salted hash of your IP address. The
          address itself is never stored.
        </li>
        <li>Your searches and filters stay in your browser and the page address.</li>
      </ul>

      <h2>Contact</h2>
      <p>
        Questions or requests: <a href={GITHUB_ISSUES}>open an issue on GitHub</a>.
      </p>
    </article>
  );
}
