import { Eyebrow, PAGE } from "../components/ui";
import { GITHUB_ISSUES } from "../links";
import { useTitle } from "../nav";

export default function Terms() {
  useTitle("Terms of use · tl;da");
  return (
    <article className={`${PAGE} max-w-prose pt-8 md:pt-12 prose-legal`}>
      <Eyebrow accent>Legal</Eyebrow>
      <h1 className="mt-3 mb-2 display text-section leading-tight">Terms of use</h1>
      <p className="text-sm font-mono text-graphite">Last updated 2026-12-13</p>

      <h2>The service</h2>
      <p>
        tl;da is a free, public index of tech job postings gathered from public job-board APIs. It
        has no accounts and no payments. See the <a href="/privacy">privacy policy</a> for what data
        it handles.
      </p>

      <h2>What tl;da is, and isn’t</h2>
      <ul>
        <li>
          The index reports what it observed, such as when a posting appeared, changed or went away.
          It can be incomplete or out of date.
        </li>
        <li>
          It is not career, legal or financial advice. Decide where to apply using your own
          judgement.
        </li>
        <li>
          Job postings belong to the companies that wrote them. Each page links to the source.
        </li>
      </ul>

      <h2>Fair use</h2>
      <p>
        Please don’t overload the service. Requests are rate limited, and we may block clients that
        ignore the limits.
      </p>

      <h2>No warranty</h2>
      <p>
        tl;da is provided “as is”, without warranty of any kind. To the extent the law allows, we
        are not liable for decisions you make based on the index.
      </p>

      <h2>Governing law</h2>
      <p>These terms are governed by the laws of the State of New York.</p>

      <h2>Contact</h2>
      <p>
        <a href={GITHUB_ISSUES}>Open an issue on GitHub</a>.
      </p>
    </article>
  );
}
