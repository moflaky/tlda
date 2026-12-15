import { PageHead, Section } from "../components/ui";
import { GITHUB_ISSUES } from "../links";
import { useTitle } from "../nav";

export default function Terms() {
  useTitle("Terms of use · tl;da");
  return (
    <>
      <PageHead title="Terms of use" sub="Last updated 2026-12-13" />

      <Section id="terms-service" title="The service">
        <div className="prose">
          <p>
            tl;da is a free, public index of tech job postings gathered from public job-board APIs.
            It has no accounts and no payments. See the <a href="/privacy">privacy policy</a> for
            what data it handles.
          </p>
        </div>
      </Section>

      <Section id="terms-is" title="What tl;da is, and isn’t">
        <div className="prose">
          <ul>
            <li>
              The index reports what it observed, such as when a posting appeared, changed or went
              away. It can be incomplete or out of date.
            </li>
            <li>
              It is not career, legal or financial advice. Decide where to apply using your own
              judgement.
            </li>
            <li>
              Job postings belong to the companies that wrote them. Each page links to the source.
            </li>
          </ul>
        </div>
      </Section>

      <Section id="terms-fair" title="Fair use">
        <div className="prose">
          <p>
            Please don’t overload the service. Requests are rate limited, and we may block clients
            that ignore the limits.
          </p>
        </div>
      </Section>

      <Section id="terms-warranty" title="No warranty">
        <div className="prose">
          <p>
            tl;da is provided “as is”, without warranty of any kind. To the extent the law allows,
            we are not liable for decisions you make based on the index.
          </p>
        </div>
      </Section>

      <Section id="terms-law" title="Governing law">
        <div className="prose">
          <p>These terms are governed by the laws of the State of New York.</p>
        </div>
      </Section>

      <Section id="terms-contact" title="Contact">
        <div className="prose">
          <p>
            <a href={GITHUB_ISSUES}>Open an issue on GitHub</a>.
          </p>
        </div>
      </Section>
    </>
  );
}
