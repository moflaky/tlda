import { CROWD, PASS, PLANS } from "@tlda/shared/plans";
import type { ReactNode } from "react";
import { ADD_LABEL, ADD_LABEL_FREE, STORE_LIVE, storeHref } from "../links";

const PASS_PRICE = `$${PASS.priceCents / 100}`;

function Check({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 mt-1 ${className}`}
    >
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}

function Section({
  id,
  children,
  className = "",
}: {
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={`mx-auto max-w-page px-6 py-24 ${className}`}>
      {children}
    </section>
  );
}

const H2 = ({ children }: { children: ReactNode }) => (
  <h2 className="m-0 font-display font-bold text-section leading-tight tracking-tight">
    {children}
  </h2>
);

function Hero() {
  return (
    <header
      id="top"
      className="mx-auto max-w-page px-6 pt-16 pb-24 flex gap-12 items-center flex-wrap"
    >
      <div className="flex-[1_1_440px] min-w-0 flex flex-col gap-6">
        <span className="self-start font-mono text-sm px-3 py-1 border border-rule-strong rounded-chip bg-card">
          tl;da = too long; didn’t apply · free Chrome extension
        </span>
        <h1 className="m-0 font-display font-bold text-hero leading-none tracking-tight">
          Know if a job is <span className="mark-under">worth it</span> before you apply.
        </h1>
        <p className="m-0 text-xl text-ink-2 max-w-prose">
          tl;da checks the company’s own careers page, spots reposted ghost listings, decodes the
          HR-speak and scores your fit. Then it tracks what you applied to and shows which companies
          actually answer.
        </p>
        <div className="flex gap-3 flex-wrap">
          <a href={storeHref()} className="btn-primary text-lg py-3">
            {ADD_LABEL_FREE}
          </a>
          <a href="#how" className="btn-outline text-lg py-3">
            See how it works
          </a>
        </div>
        <span className="text-sm text-graphite">
          Free with a Google account: {PLANS.free.decodesPerDay} decodes a day, no card. Your resume
          stays in your browser.
        </span>
      </div>
      <HeroMock />
    </header>
  );
}

function HeroMock() {
  return (
    <div
      className="flex-[1_1_400px] min-w-0 flex gap-4 items-start flex-wrap"
      aria-label="Example decode"
      role="img"
    >
      <div className="flex-[1_1_220px] min-w-0 bg-card border border-rule rounded-card p-6 flex flex-col gap-2 text-sm text-ink-2">
        <b className="font-display text-lg text-ink">Senior Backend Engineer</b>
        <span>
          We’re a <mark className="bg-marker text-ink">fast-paced, scrappy team</mark> looking for
          someone who <mark className="bg-marker text-ink">wears many hats</mark>…
        </span>
        <span>
          You have 5+ years with C# or Go and love event-driven systems. Kubernetes is a must…
        </span>
        <span>
          <mark className="bg-marker text-ink">Competitive salary</mark> and unlimited PTO.
        </span>
        <div className="h-2 w-4/5 bg-skeleton rounded-control" />
        <div className="h-2 w-2/3 bg-skeleton rounded-control" />
      </div>
      <div className="flex-[0_0_210px] bg-ink text-paper rounded-card p-5 flex flex-col gap-3 sm:mt-8 text-sm">
        <div className="flex items-baseline gap-2">
          <span className="font-display font-bold text-3xl bg-highlight text-on-highlight px-2 rounded-control">
            74
          </span>
          <span>fit score</span>
        </div>
        <span>
          <b>“Wears many hats”</b>
          <br />= understaffed
        </span>
        <span>
          <b>“Competitive salary”</b>
          <br />= not listed. Est. $135–160k (inferred)
        </span>
        <span>
          <b>Ghost risk:</b>{" "}
          <span className="bg-flag-soft text-flag-ink px-1 rounded-control font-semibold">
            ! High
          </span>
          <br />
          not on Acme’s careers page
        </span>
      </div>
    </div>
  );
}

const STEPS = [
  [
    "Add your resume once",
    "Drop a PDF or DOCX. It’s parsed in your browser and never stored on our servers.",
  ],
  [
    "Open any job post",
    "A small Decode button appears on LinkedIn, Indeed, Greenhouse, Lever, Ashby and Workday, or press Alt+Shift+D on any page.",
  ],
  [
    "Get the verdict",
    "Ghost risk, fit score, real requirements, red flags and a salary signal in the side panel, in about five seconds. Click Apply and it lands in your tracker.",
  ],
] as const;

function How() {
  return (
    <div id="how" className="bg-card border-y border-rule">
      <Section className="flex flex-col gap-12">
        <H2>Three clicks from “huh?” to “apply” or “pass.”</H2>
        <ol className="m-0 p-0 list-none flex gap-8 flex-wrap">
          {STEPS.map(([title, body], i) => (
            <li key={title} className="flex-[1_1_260px] flex flex-col gap-3">
              <span className="font-mono font-medium text-match-ink" aria-hidden="true">
                0{i + 1}
              </span>
              <h3 className="m-0 font-display font-bold text-2xl">{title}</h3>
              <p className="m-0 text-ink-2">{body}</p>
            </li>
          ))}
        </ol>
      </Section>
    </div>
  );
}

const EVIDENCE = [
  [
    "Careers-page check",
    "Is it on their own site?",
    "We look for the role on the company’s own job board. Live there is a great sign. Missing, or quietly removed, is not.",
  ],
  [
    "Repost radar",
    "Seen it before?",
    "tl;da remembers every post its users open, so it can tell you when the same listing keeps getting re-posted for months.",
  ],
  [
    "Response rates",
    "Will anyone answer?",
    "Tap “Applied”, tell us later how it went, and see how often each company actually replies, pooled anonymously from tl;da users.",
  ],
] as const;

function Evidence() {
  return (
    <Section className="pb-0 flex flex-col gap-10">
      <div className="flex flex-col gap-3 max-w-prose">
        <H2>Is this job still open?</H2>
        <p className="m-0 text-lg text-ink-2">
          Ghost jobs waste your evenings. tl;da doesn’t guess: it shows the evidence.
        </p>
      </div>
      <div className="flex gap-6 flex-wrap">
        {EVIDENCE.map(([kicker, title, body], i) => {
          const accent = i === EVIDENCE.length - 1;
          return (
            <div
              key={kicker}
              className={`flex-[1_1_280px] rounded-card p-8 flex flex-col gap-2 ${
                accent ? "bg-highlight text-on-highlight" : "bg-card border border-rule"
              }`}
            >
              <span
                className={`font-mono font-medium text-sm uppercase ${accent ? "" : "text-match-ink"}`}
              >
                {kicker}
              </span>
              <h3 className="m-0 font-display font-bold text-2xl">{title}</h3>
              <p className={`m-0 ${accent ? "" : "text-ink-2"}`}>{body}</p>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

const PHRASES = [
  ["“Wear many hats”", "You’ll be doing two jobs. Ask how big the team is.", "flag"],
  [
    "“Competitive salary”",
    "Not listed. We estimate a range from the title, level and location.",
    "flag",
  ],
  ["“Like a family”", "Boundaries may be blurry. Ask about after-hours expectations.", "flag"],
  ["“Nice to have: Kubernetes”", "Genuinely optional. Don’t let it stop you applying.", "match"],
] as const;

function Phrases() {
  return (
    <Section className="flex gap-12 flex-wrap items-center">
      <div className="flex-[1_1_360px] min-w-0 flex flex-col gap-4">
        <H2>We speak fluent HR.</H2>
        <p className="m-0 text-lg text-ink-2">
          Job posts are written to attract, not to inform. tl;da translates the phrases that hide
          the real story.
        </p>
      </div>
      <dl className="m-0 flex-[1_1_480px] min-w-0 bg-card border border-rule rounded-card overflow-hidden">
        {PHRASES.map(([phrase, meaning, kind]) => (
          <div
            key={phrase}
            className="flex gap-4 px-6 py-4 border-b border-rule last:border-b-0 flex-wrap"
          >
            <dt
              className={`flex-[1_1_200px] self-start font-semibold px-2 rounded-control ${
                kind === "flag" ? "bg-flag-soft text-flag-ink" : "bg-match-soft text-match-ink"
              }`}
            >
              <span aria-hidden="true">{kind === "flag" ? "! " : "✓ "}</span>
              {phrase}
            </dt>
            <dd className="m-0 flex-[1_1_200px] text-ink-2">{meaning}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

const PROMISES = [
  "No resume storage on our servers",
  "Only runs on job sites you visit",
  "Delete your account and history in one click",
  "Outcomes count only as anonymous company totals",
];

function PrivacyBand() {
  return (
    <div className="bg-ink text-paper">
      <Section className="py-20 flex gap-12 flex-wrap items-center">
        <div className="flex-[1_1_400px] flex flex-col gap-3">
          <H2>
            Your resume is{" "}
            <span className="bg-highlight text-on-highlight px-2 rounded-control">yours</span>.
          </H2>
          <p className="m-0 text-lg">
            It’s parsed in your browser and kept on your device. We send it to the AI only for the
            decode you asked for, through paid APIs that don’t train on your data, and we never save
            it.{" "}
            <a href="/privacy" className="underline">
              Read the privacy policy
            </a>
            .
          </p>
        </div>
        <ul className="flex-[1_1_340px] m-0 p-0 list-none flex flex-col gap-3 text-md">
          {PROMISES.map((p) => (
            <li key={p} className="flex gap-3">
              <Check />
              {p}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

const FREE_FEATURES = [
  `${PLANS.free.decodesPerDay} decodes a day`,
  "Ghost risk + careers-page check",
  "Fit score with your resume",
  "Application tracker with follow-ups",
  "Response rates when you share an outcome",
];
const PASS_FEATURES = [
  `Everything in Free, ${PLANS.pass.decodesPerDay} decodes a day`,
  "Sharper fit scores (premium AI)",
  "Resume bullets tailored to each job",
  "Cover letters + likely interview questions",
  "Response rates always unlocked, CSV export",
];

function PlanCard({
  name,
  price,
  note,
  features,
  cta,
  accent,
}: {
  name: string;
  price: string;
  note?: string;
  features: string[];
  cta: string;
  accent?: boolean;
}) {
  return (
    <div
      className={`flex-[1_1_320px] rounded-card p-8 flex flex-col gap-4 ${
        accent ? "bg-highlight text-on-highlight" : "bg-card border border-rule"
      }`}
    >
      <h3 className="m-0 font-semibold text-sm uppercase tracking-wide">{name}</h3>
      <p className="m-0 font-display font-bold text-price">
        {price}
        {note && <span className="font-ui font-medium text-md"> {note}</span>}
      </p>
      <ul className="m-0 p-0 list-none flex flex-col gap-2">
        {features.map((f) => (
          <li key={f} className="flex gap-2">
            <Check />
            {f}
          </li>
        ))}
      </ul>
      <a href={storeHref()} className={`mt-auto ${accent ? "btn-primary" : "btn-outline"}`}>
        {cta}
      </a>
    </div>
  );
}

function Pricing() {
  return (
    <Section id="pricing" className="flex flex-col gap-10">
      <div className="flex flex-col gap-3">
        <H2>Free for everyday use. A Pass for the hunt.</H2>
        <p className="m-0 text-lg text-ink-2">
          No subscription. Job hunts end; your bill should too.
        </p>
      </div>
      <div className="flex gap-6 flex-wrap items-stretch">
        <PlanCard name="Free" price="$0" features={FREE_FEATURES} cta={ADD_LABEL} />
        <PlanCard
          name="Job Hunt Pass"
          price={PASS_PRICE}
          note={`one-time · ${PASS.days} days`}
          features={PASS_FEATURES}
          cta="Get the Pass"
          accent
        />
      </div>
      <p className="m-0 text-sm text-graphite">
        Nothing renews. Need more time? Buy another Pass and it adds {PASS.days} days. You buy the
        Pass inside the extension.
      </p>
    </Section>
  );
}

const FAQ = [
  [
    "Which sites does it work on?",
    "LinkedIn, Indeed, Greenhouse, Lever, Ashby and Workday get a Decode button. On any other page, open the side panel and press Alt+Shift+D.",
  ],
  [
    "Is the salary estimate accurate?",
    "When the post lists pay, we show it. When it doesn’t, we infer a range and label it clearly as a guess.",
  ],
  [
    "Do I need a resume?",
    "No. Without one you still get the decode, flags and salary signal, just not the fit score or gaps.",
  ],
  [
    "How do you know if a job is a ghost job?",
    "We never claim to know for sure. We show evidence: whether the role is live on the company’s own careers page, how old the post is, whether we’ve seen it re-posted, talent-pool wording, a missing pay range where it’s usually required, and how often the company answers tl;da users.",
  ],
  [
    "What happens with my application outcomes?",
    `They power your own tracker. If sharing is on, they also count toward anonymous company totals like “38 applied, 9 heard back”, shown only once at least ${CROWD.minReports} people have reported. Never your name or resume. Turn it off any time in Settings.`,
  ],
  [
    "Is the Pass a subscription?",
    `No. It’s a one-time ${PASS_PRICE} for ${PASS.days} days and nothing renews. Buy another one any time to add ${PASS.days} more days.`,
  ],
  [
    "Does it work in Edge or Brave?",
    "Any Chromium browser that supports Chrome extensions and the side panel should work. Firefox is on the roadmap.",
  ],
] as const;

function Faq() {
  return (
    <div id="faq" className="bg-card border-t border-rule">
      <div className="mx-auto max-w-prose px-6 py-24 flex flex-col gap-2">
        <h2 className="m-0 mb-6 font-display font-bold text-section leading-tight">Questions</h2>
        {FAQ.map(([q, a]) => (
          <details key={q} className="border-b border-rule">
            <summary className="font-semibold text-lg py-4 min-h-touch">{q}</summary>
            <p className="m-0 pb-4 text-ink-2">{a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}

function FinalCta() {
  return (
    <Section id="install" className="flex flex-col items-center gap-6 text-center">
      <h2 className="m-0 font-display font-bold text-hero leading-none tracking-tight max-w-prose">
        Stop reading job posts. Start <span className="mark-under">decoding</span> them.
      </h2>
      {STORE_LIVE ? (
        <a href={storeHref()} className="btn-primary text-lg py-3">
          {ADD_LABEL_FREE}
        </a>
      ) : (
        <p className="m-0 text-lg text-ink-2">
          tl;da is in review for the Chrome Web Store. It’s free to install once it’s listed.
        </p>
      )}
    </Section>
  );
}

export function Landing() {
  return (
    <>
      <Hero />
      <How />
      <Evidence />
      <Phrases />
      <PrivacyBand />
      <Pricing />
      <Faq />
      <FinalCta />
    </>
  );
}
