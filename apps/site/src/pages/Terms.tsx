import { CONTACT_EMAIL } from "../links";

/** Interim text, not legal advice. Rewritten in I3. */
export function Terms() {
  return (
    <article className="mx-auto max-w-prose px-6 py-16 prose-legal">
      <h1 className="m-0 font-display font-bold text-section leading-tight">Terms of use</h1>
      <p className="text-sm text-graphite">Interim text. Last updated: [date of publication]</p>
      <p className="bg-highlight-soft border border-rule rounded-card p-4 text-ink">
        Draft: these terms are awaiting review and may change before launch.
      </p>

      <h2>The service</h2>
      <p>
        tl;da is a free, public index of tech job postings gathered from public job-board APIs. It
        is free to use, with no accounts and no payments. See the{" "}
        <a href="/privacy">privacy policy</a> for what data it handles.
      </p>

      <h2>What tl;da is, and isn’t</h2>
      <ul>
        <li>
          The index reports facts it observed, such as when a posting appeared, changed or
          disappeared. It can be incomplete or out of date.
        </li>
        <li>
          tl;da is not career, legal or financial advice. Decide where to apply using your own
          judgement.
        </li>
      </ul>

      <h2>Fair use</h2>
      <p>
        Please don’t overload the service. Requests are rate limited, and we may block clients that
        ignore the limits.
      </p>

      <h2>Liability</h2>
      <p>
        tl;da is provided “as is”. To the extent the law allows, we aren’t liable for decisions you
        make based on the index. [Liability cap and governing law to confirm at review.]
      </p>

      <h2>Contact</h2>
      <p>
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </p>
    </article>
  );
}
