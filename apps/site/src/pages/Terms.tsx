import { PASS, PLANS } from "@tlda/shared/plans";
import { CONTACT_EMAIL } from "../links";

/** Plain-language DRAFT. Not legal advice: have it reviewed before launch (RELEASE.md §2). */
export function Terms() {
  return (
    <article className="mx-auto max-w-prose px-6 py-16 prose-legal">
      <h1 className="m-0 font-display font-bold text-section leading-tight">Terms of use</h1>
      <p className="text-sm text-graphite">Last updated: [date of publication]</p>
      <p className="bg-highlight-soft border border-rule rounded-card p-4 text-ink">
        Draft: these terms are awaiting review and may change before launch.
      </p>

      <h2>The service</h2>
      <p>
        tl;da is a browser extension and web service that decodes job posts, estimates ghost-job
        risk, compares posts with your resume and tracks your applications. By installing or using
        it you agree to these terms and to the <a href="/privacy">privacy policy</a>.
      </p>

      <h2>What tl;da is, and isn’t</h2>
      <ul>
        <li>
          Decodes are produced by AI and by rules applied to public signals. They can be wrong.
          Ghost risk is an estimate with its reasons shown, not a statement that a job does or
          doesn’t exist.
        </li>
        <li>Salary ranges marked “inferred” are guesses, not offers.</li>
        <li>
          tl;da is not career, legal or financial advice. Decide where to apply using your own
          judgement.
        </li>
        <li>
          Company response rates come from tl;da users’ own reports and may not reflect every
          applicant.
        </li>
      </ul>

      <h2>Your account</h2>
      <ul>
        <li>
          You need a Google account to sign in. Keep it secure; you’re responsible for activity
          under it.
        </li>
        <li>One free account per person. Don’t create accounts to get around the daily limits.</li>
        <li>You must be old enough to form a contract where you live.</li>
      </ul>

      <h2>Plans and payment</h2>
      <ul>
        <li>
          The Free plan includes {PLANS.free.decodesPerDay} decodes a day. Limits may change; we’ll
          show the current limits in the extension.
        </li>
        <li>
          The Job Hunt Pass is a one-time payment of ${PASS.priceCents / 100} for {PASS.days} days
          of Pass features. It is not a subscription and never renews. Buying another Pass adds{" "}
          {PASS.days} days.
        </li>
        <li>
          Pass limits are generous but fair-use ({PLANS.pass.decodesPerDay} decodes a day). Payments
          are handled by Stripe.
        </li>
        <li>
          Refunds: [refund policy to confirm before launch, for example within 7 days of purchase on
          request]. A refunded Pass ends right away.
        </li>
        <li>
          If tl;da is paused (for example while we fix a fault or hold costs down), we may extend
          active Passes for the time lost.
        </li>
      </ul>

      <h2>Fair use</h2>
      <p>
        Don’t use tl;da to scrape job sites, resell decodes, overload the service, reverse-engineer
        it to get around limits, or submit content that isn’t a job post or a resume. We may suspend
        accounts that do.
      </p>

      <h2>Your content</h2>
      <p>
        You keep the rights to your resume and to what you write. You let us process it only to
        provide the service, as the privacy policy describes. Tailored bullets and cover letters we
        generate are yours to use.
      </p>

      <h2>Changes and ending</h2>
      <p>
        We may change these terms; we’ll update the date above and, for significant changes, tell
        you in the extension. You can stop using tl;da and delete your account at any time in
        Settings. We may end the service; if we do, we’ll give notice and refund the unused part of
        any active Pass.
      </p>

      <h2>Liability</h2>
      <p>
        tl;da is provided “as is”. To the extent the law allows, we aren’t liable for decisions you
        make based on a decode, or for indirect losses. [Liability cap and governing law to confirm
        at review.]
      </p>

      <h2>Contact</h2>
      <p>
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </p>
    </article>
  );
}
