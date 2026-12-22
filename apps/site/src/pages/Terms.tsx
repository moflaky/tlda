import { PageHead } from "../components/ui";
import { GITHUB_ISSUES } from "../links";
import { useTitle } from "../nav";

export default function Terms() {
  useTitle("Terms of use · tl;da");
  return (
    <>
      <PageHead title="Terms of use" sub="Last updated 2026-12-15" />
      <div className="w pt-8 pb-8">
        <div className="legal">
          <section aria-labelledby="terms-service">
            <h2 id="terms-service">The service</h2>
            <div className="prose">
              <p>
                tl;da is a free, public index of job postings gathered from public job-board APIs.
                It has no accounts and no payments. See the <a href="/privacy">privacy policy</a>{" "}
                for what data it handles.
              </p>
            </div>
          </section>

          <section aria-labelledby="terms-is">
            <h2 id="terms-is">What tl;da is, and isn’t</h2>
            <div className="prose">
              <ul>
                <li>
                  The index reports what it observed, such as when a posting appeared, changed or
                  went away. It can be incomplete or out of date.
                </li>
                <li>
                  It is not career, legal or financial advice. Decide where to apply using your own
                  judgement.
                </li>
                <li>
                  Job postings belong to the companies that wrote them. Each page links to the
                  source.
                </li>
              </ul>
            </div>
          </section>

          <section aria-labelledby="terms-fair">
            <h2 id="terms-fair">Fair use</h2>
            <div className="prose">
              <p>
                Please don’t overload the service. Requests are rate limited, and we may block
                clients that ignore the limits.
              </p>
            </div>
          </section>

          <section aria-labelledby="terms-warranty">
            <h2 id="terms-warranty">No warranty</h2>
            <div className="prose">
              <p>
                tl;da is provided “as is”, without warranty of any kind. To the extent the law
                allows, we are not liable for decisions you make based on the index.
              </p>
            </div>
          </section>

          <section aria-labelledby="terms-law">
            <h2 id="terms-law">Governing law</h2>
            <div className="prose">
              <p>These terms are governed by the laws of the State of New York.</p>
            </div>
          </section>

          <section aria-labelledby="terms-contact">
            <h2 id="terms-contact">Contact</h2>
            <div className="prose">
              <p>
                <a href={GITHUB_ISSUES}>Open an issue on GitHub</a>.
              </p>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
