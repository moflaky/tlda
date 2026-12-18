import { PageHead } from "../components/ui";
import { GITHUB_ISSUES } from "../links";
import { useTitle } from "../nav";

export default function Privacy() {
  useTitle("Privacy policy · tl;da");
  return (
    <>
      <PageHead title="Privacy policy" sub="Last updated 2026-12-15" />
      <div className="w pb-8">
        <div className="legal">
          <section>
            <div className="prose">
              <p>
                tl;da is a free, public index of job postings. It has no accounts, no payments, no
                cookies, no tracking and no ads. It holds no personal data about you.
              </p>
            </div>
          </section>

          <section aria-labelledby="privacy-source">
            <h2 id="privacy-source">Where the data comes from</h2>
            <div className="prose">
              <p>
                The index is built from the public job-board APIs that companies publish through
                Greenhouse, Lever and Ashby. It describes postings and companies, not visitors.
              </p>
            </div>
          </section>

          <section aria-labelledby="privacy-stores">
            <h2 id="privacy-stores">What this site stores about you</h2>
            <div className="prose">
              <ul>
                <li>The site sets no cookies and runs no analytics or ad scripts.</li>
                <li>
                  Cloudflare hosts the site. Its standard server logs apply, under Cloudflare’s own
                  privacy policy.
                </li>
                <li>
                  To limit abuse, a request counter is keyed by a salted hash of your IP address.
                  The address itself is never stored.
                </li>
                <li>Your searches and filters stay in your browser and the page address.</li>
              </ul>
            </div>
          </section>

          <section aria-labelledby="privacy-contact">
            <h2 id="privacy-contact">Contact</h2>
            <div className="prose">
              <p>
                Questions or requests: <a href={GITHUB_ISSUES}>open an issue on GitHub</a>.
              </p>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
