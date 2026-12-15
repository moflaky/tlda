import { PageHead, Section } from "../components/ui";
import { GITHUB_ISSUES } from "../links";
import { useTitle } from "../nav";

export default function Privacy() {
  useTitle("Privacy policy · tl;da");
  return (
    <>
      <PageHead title="Privacy policy" sub="Last updated 2026-12-13" />
      <div className="prose pb-8">
        <p>
          tl;da is a free, public index of tech job postings. It has no accounts, no payments, no
          cookies, no tracking and no ads. It holds no personal data about you.
        </p>
      </div>

      <Section id="privacy-source" title="Where the data comes from">
        <div className="prose">
          <p>
            The index is built from the public job-board APIs that companies publish through
            Greenhouse, Lever and Ashby. It describes postings and companies, not visitors.
          </p>
        </div>
      </Section>

      <Section id="privacy-stores" title="What this site stores about you">
        <div className="prose">
          <ul>
            <li>The site sets no cookies and runs no analytics or ad scripts.</li>
            <li>
              Cloudflare hosts the site. Its standard server logs apply, under Cloudflare’s own
              privacy policy.
            </li>
            <li>
              To limit abuse, a request counter is keyed by a salted hash of your IP address. The
              address itself is never stored.
            </li>
            <li>Your searches and filters stay in your browser and the page address.</li>
          </ul>
        </div>
      </Section>

      <Section id="privacy-contact" title="Contact">
        <div className="prose">
          <p>
            Questions or requests: <a href={GITHUB_ISSUES}>open an issue on GitHub</a>.
          </p>
        </div>
      </Section>
    </>
  );
}
