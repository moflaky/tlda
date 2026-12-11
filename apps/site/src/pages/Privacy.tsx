import { CROWD, PLANS } from "@tlda/shared/plans";
import { LEGAL_UPDATED, MIN_AGE } from "../legal";
import { CONTACT_EMAIL } from "../links";

/**
 * Must match what the product does: docs/SPEC.md §11 (Privacy), the D1 schema
 * (apps/api/migrations) and the purge cron (SPEC §9). Change this page when any of those change.
 */
export function Privacy() {
  return (
    <article className="mx-auto max-w-prose px-6 py-16 prose-legal">
      <h1 className="m-0 font-display font-bold text-section leading-tight">Privacy policy</h1>
      <p className="text-sm text-graphite">Last updated: {LEGAL_UPDATED}</p>

      <p>
        tl;da is a Chrome extension that decodes job posts and compares them with your resume. This
        page says what data it handles, where it goes and how to delete it. In short: your resume
        stays on your device and is never saved on our servers.
      </p>

      <h2>Your resume</h2>
      <ul>
        <li>
          When you add a resume, the extension reads the file in your browser and keeps the text in
          your browser’s extension storage on your device.
        </li>
        <li>
          Each time you decode a job or ask for tailored bullets, a cover letter or interview
          questions, the resume text is sent to our server for that one request, passed to the AI
          provider, and discarded. We never store it in our database and never write it to logs. We
          keep only a one-way hash of it, so we can tell whether a cached result still applies.
        </li>
        <li>
          The results we return (fit score, gaps, and any tailored bullets, cover letter or
          interview questions you ask for) are saved with your account so you can see them again in
          your history.
        </li>
        <li>Remove the resume any time in the side panel’s Settings, under Resume.</li>
      </ul>

      <h2>Your account</h2>
      <ul>
        <li>
          You sign in with Google. We receive and keep your email address and Google’s account id
          for you. We don’t receive your Google password or anything else from your Google account.
        </li>
        <li>
          To stop abuse of the free plan, we keep a salted hash of the IP address you signed up from
          and short-lived rate-limit counters, not the IP address itself. These are deleted after 60
          days. Sign-up is protected by Cloudflare Turnstile.
        </li>
        <li>We keep a count of how many decodes you used each day, to apply the daily limit.</li>
      </ul>

      <h2>Jobs you decode and your tracker</h2>
      <ul>
        <li>
          When you decode a job, the extension sends the text of the post you are looking at and its
          address. We save the decode (the job’s title, company, link and the results) to your
          history, along with any status you set (Applied, Interviewing and so on) and follow-up
          reminders.
        </li>
        <li>
          On the free plan, history holds up to {PLANS.free.historyLimit} jobs, and jobs you only
          saved are deleted after {PLANS.free.historyTtlDays} days. Jobs you marked as applied stay
          until you remove them.
        </li>
        <li>
          tl;da also keeps an anonymous memory of job posts (a fingerprint of the post, when it was
          seen and whether it was on the company’s careers page) to spot reposted listings. It
          contains no user ids.
        </li>
        <li>
          To check a company’s careers page, our server queries the public job-board APIs of
          Greenhouse, Lever and Ashby. Those requests carry no information about you.
        </li>
        <li>
          The extension reads only the job page you have open, and only to decode it or to ask
          whether you applied. It does not read your browsing history.
        </li>
      </ul>

      <h2>Shared outcomes</h2>
      <p>
        If “Share my outcomes anonymously” is on (Settings › Sharing; it starts on), the statuses
        you set count toward company-level totals such as “38 applied, 9 heard back”. Totals are
        shown only once at least {CROWD.minReports} people have reported for that company, never per
        job, and never with your name, email or resume. Turn the setting off any time; Clear history
        also withdraws the outcomes you shared.
      </p>

      <h2>Payments</h2>
      <p>
        The Job Hunt Pass is paid through Stripe. Stripe collects your card details; we never see
        them. We keep your Stripe customer id, the amount, the date and whether the payment was
        refunded.
      </p>

      <h2>Who processes your data</h2>
      <ul>
        <li>
          <b>Cloudflare</b> hosts our server and database (Workers and D1) and runs Turnstile.
        </li>
        <li>
          <b>Anthropic</b> runs the AI that reads job posts and your resume. We use its paid API,
          whose terms do not allow training on the data we send.
        </li>
        <li>
          <b>Stripe</b> handles payments.
        </li>
        <li>
          <b>Google</b> handles sign-in.
        </li>
      </ul>
      <p>
        We also disclose data if the law requires it (for example a valid court order), or to
        protect tl;da and its users from fraud, abuse or security threats. Where we can, we’ll tell
        you first.
      </p>
      <p>
        We don’t sell your data, show ads, or use analytics or tracking scripts, in the extension or
        on this site.
      </p>

      <h2>Deleting your data</h2>
      <ul>
        <li>
          <b>Clear history</b> (Settings › Privacy) deletes every decode, status and tailored result
          in your history.
        </li>
        <li>
          <b>Delete account and all data</b> (Settings › Privacy) deletes your account and
          everything tied to it from our database. The anonymous job memory described above is not
          tied to you and stays.
        </li>
        <li>Uninstalling the extension removes the resume and settings stored on your device.</li>
      </ul>

      <h2>How long we keep data</h2>
      <ul>
        <li>
          Your account, history and payment records: until you delete them, or your account, as
          above. Stripe keeps its own payment records under its own privacy policy.
        </li>
        <li>Hashed IP addresses, rate-limit counters and daily usage counts: 60 days.</li>
        <li>Sign-in codes and tokens: until they expire or you sign out.</li>
        <li>Emails you send us: as long as we need them to help you, then deleted.</li>
        <li>
          Backups: deleted data can stay in our database backups for up to 30 days before those
          backups are removed.
        </li>
      </ul>

      <h2>Your rights</h2>
      <p>
        You can see, change and delete your data in the extension at any time, and turn outcome
        sharing off. You can also email us to ask for a copy of the data tied to your account, to
        correct it or to delete it, and we’ll answer within 30 days. Depending on where you live
        (for example the EU, UK or California), the law gives you these rights and the right to
        complain to your data-protection authority. We don’t sell your personal information or share
        it for advertising.
      </p>

      <h2>Where data is processed</h2>
      <p>
        Our server runs on Cloudflare’s global network, and our processors may handle data in the
        United States and other countries. They are bound by data-processing terms that protect it.
      </p>

      <h2>Security</h2>
      <p>
        All traffic uses HTTPS. Sign-in tokens are stored only as hashes, IP addresses only as
        salted hashes, and only the account owner can read their history.
      </p>

      <h2>Cookies and tracking</h2>
      <p>
        This website sets no cookies and loads nothing from other sites. The extension keeps its
        settings, your resume and your sign-in in your browser’s extension storage, not in cookies.
      </p>

      <h2>Children</h2>
      <p>
        tl;da is not for anyone under {MIN_AGE}. If you believe a child has created an account,
        email us and we’ll delete it.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        If we change this policy, we’ll update the date at the top. If a change affects how we use
        data you’ve already given us, we’ll tell you in the extension first.
      </p>

      <h2>Contact</h2>
      <p>
        tl;da is the controller of the data described here. Questions or requests:{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </article>
  );
}
