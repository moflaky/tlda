import { PASS, PLANS } from "@tlda/shared/plans";
import { GOVERNING_LAW, LEGAL_UPDATED, MIN_AGE, REFUND_DAYS } from "../legal";
import { CONTACT_EMAIL } from "../links";

const PRICE = `$${PASS.priceCents / 100}`;

/** Plain-language terms. Not legal advice: have them reviewed (see src/legal.ts). */
export function Terms() {
  return (
    <article className="mx-auto max-w-prose px-6 py-16 prose-legal">
      <h1 className="m-0 font-display font-bold text-section leading-tight">Terms of use</h1>
      <p className="text-sm text-graphite">Last updated: {LEGAL_UPDATED}</p>

      <h2>Who we are</h2>
      <p>
        tl;da (“we”, “us”) is a browser extension and web service that decodes job posts, estimates
        ghost-job risk, compares posts with your resume and tracks your applications. By installing
        or using it you agree to these terms and to our <a href="/privacy">privacy policy</a>. If
        you don’t agree, don’t use tl;da.
      </p>

      <h2>What tl;da is, and isn’t</h2>
      <ul>
        <li>
          Decodes are produced by AI and by rules applied to public signals. They can be wrong.
          Ghost risk is an estimate with its reasons shown, not a statement that a job does or
          doesn’t exist.
        </li>
        <li>Salary ranges marked “inferred” are estimates, not offers.</li>
        <li>
          tl;da is not career, legal or financial advice. You decide where to apply, using your own
          judgement.
        </li>
        <li>
          Company response rates come from tl;da users’ own reports and may not reflect every
          applicant.
        </li>
        <li>
          tl;da is not affiliated with, or endorsed by, LinkedIn, Indeed, Greenhouse, Lever, Ashby,
          Workday or the employers whose posts you decode.
        </li>
      </ul>

      <h2>Your account</h2>
      <ul>
        <li>You must be at least {MIN_AGE} years old to use tl;da.</li>
        <li>
          You sign in with a Google account. Keep it secure; you’re responsible for what happens
          under your account.
        </li>
        <li>One free account per person. Don’t create extra accounts to get around the limits.</li>
      </ul>

      <h2>Plans and payment</h2>
      <ul>
        <li>
          The Free plan includes {PLANS.free.decodesPerDay} decodes a day. We may change free
          limits; the extension always shows the current ones.
        </li>
        <li>
          The Job Hunt Pass is a one-time payment of {PRICE} (plus any tax shown at checkout) for{" "}
          {PASS.days} days of Pass features, starting when you pay. It is not a subscription and
          never renews. Buying another Pass adds {PASS.days} days.
        </li>
        <li>Pass use is generous but fair-use: up to {PLANS.pass.decodesPerDay} decodes a day.</li>
        <li>Payments are processed by Stripe. We never see your card details.</li>
        <li>
          If tl;da is paused for a day or more (for example while we fix a fault), we may extend
          active Passes by the time lost.
        </li>
      </ul>

      <h2>Refunds</h2>
      <p>
        If you’re not happy with the Pass, email{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> within {REFUND_DAYS} days of buying
        it and we’ll refund it in full. No reason needed. The refund goes back to the card you paid
        with, and the Pass ends when it is refunded. After {REFUND_DAYS} days we don’t refund partly
        used Passes, except where the law requires it or as described under “Changes and ending”.
      </p>

      <h2>Fair use</h2>
      <p>Don’t use tl;da to:</p>
      <ul>
        <li>scrape job sites or resell decodes;</li>
        <li>overload the service, or get around its limits, rate limits or security;</li>
        <li>submit content that isn’t a job post or your own resume;</li>
        <li>break the law or the terms of the sites you use it on.</li>
      </ul>
      <p>
        We may suspend or close accounts that do. If we close a paid account for breaking these
        terms, we don’t refund the Pass.
      </p>

      <h2>Your content</h2>
      <p>
        You keep all rights to your resume and anything you write. You let us process it only to run
        the service, as the privacy policy describes. The tailored bullets, cover letters and
        interview questions tl;da writes for you are yours to use. Check them before you send them.
      </p>

      <h2>Our software and brand</h2>
      <p>
        The tl;da extension, website, name, logo and design belong to us. You may use them as part
        of using tl;da, but not copy, modify, resell or reverse-engineer them, or present another
        site or product as connected to tl;da.
      </p>

      <h2>Other services</h2>
      <p>
        tl;da works alongside services we don’t control, such as job sites, Google sign-in and
        Stripe. Their own terms apply to your use of them, and we aren’t responsible for their
        content, availability or what they do with your data. If a job site changes, a feature that
        depends on it may stop working until we update tl;da.
      </p>

      <h2>Changes and ending</h2>
      <ul>
        <li>
          We may update these terms. We’ll change the date at the top and, for significant changes,
          tell you in the extension before they take effect. If you keep using tl;da after that, the
          new terms apply.
        </li>
        <li>
          You can stop using tl;da and delete your account at any time in the extension’s Settings.
        </li>
        <li>
          We may change prices with at least 30 days’ notice. A change never affects a Pass you have
          already bought.
        </li>
        <li>
          We may change or end the service. If we end it, we’ll give at least 30 days’ notice and
          refund the unused days of any active Pass.
        </li>
      </ul>

      <h2>Disclaimer and liability</h2>
      <p>
        tl;da is provided “as is” and “as available”, without warranties of any kind, to the extent
        the law allows. We don’t promise it will be accurate, uninterrupted or error-free.
      </p>
      <p>
        To the extent the law allows, we aren’t liable for indirect or consequential losses, or for
        decisions you make based on a decode, and our total liability to you for any claim is
        limited to the amount you paid us in the 12 months before the claim. Nothing in these terms
        limits rights you have under consumer law that can’t be limited by contract.
      </p>

      <p>
        If you misuse tl;da or break these terms and that leads to a claim against us, you agree to
        cover the reasonable costs of that claim, to the extent the law allows.
      </p>

      <h2>Disputes and governing law</h2>
      <p>
        If something goes wrong, email us first: most problems can be fixed quickly, and we’ll try
        in good faith to resolve it within 30 days before either of us takes formal action.
      </p>
      <p>
        These terms are governed by the laws of {GOVERNING_LAW}, except where the consumer law of
        the place you live gives you more protection.
      </p>

      <h2>The rest</h2>
      <ul>
        <li>
          These terms and the privacy policy are the whole agreement between you and us about tl;da.
        </li>
        <li>If part of these terms can’t be enforced, the rest still applies.</li>
        <li>If we don’t enforce a term straight away, we can still enforce it later.</li>
        <li>
          We may transfer these terms to whoever takes over tl;da; your rights under them stay the
          same. You can’t transfer your account.
        </li>
        <li>
          We aren’t responsible for delays or failures caused by events outside our reasonable
          control, such as outages at our providers.
        </li>
      </ul>

      <h2>Contact</h2>
      <p>
        Questions about these terms: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </p>
    </article>
  );
}
