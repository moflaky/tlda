import { PASS, PLANS } from "@tlda/shared";
import type { ReactNode } from "react";
import { Button, Card, Header, IconButton } from "../../ui";
import { CheckIcon, CloseIcon } from "../../ui/icons";
import type { PassEntry } from "../../state/store";
import { CheckoutButton } from "../parts/PassCheckout";
import { countdown, localTime, longDate } from "../parts/time";
import { useActions, useApp } from "../useApp";

/** One line under the headline when the user came from a feature, not from a limit. */
const LEDE: Record<PassEntry, string> = {
  meter: "More decodes a day, and everything below.",
  upsell: "Tailored bullets and a cover letter for every job you decode.",
  export: "Export your whole tracker as a CSV, and keep every job you save.",
  stats: "See how often a company answers, without having to share an outcome first.",
};

const BENEFITS = [
  `${PLANS.pass.decodesPerDay} decodes a day`,
  "Premium fit scoring",
  "Tailored bullets, cover letters and interview questions",
  "Company response rates, always on",
  "Full tracker and CSV export",
];

function Frame({ title, children }: { title: string; children: ReactNode }) {
  const app = useActions();
  return (
    <div className="mx-auto flex min-h-screen max-w-panel flex-col bg-paper">
      <Header
        variant="back"
        title={title}
        onBack={() => app.back()}
        action={
          <IconButton aria-label="Close" onClick={() => app.back()}>
            <CloseIcon width={20} height={20} />
          </IconButton>
        }
      />
      <main className="flex flex-1 flex-col gap-4 p-5">{children}</main>
    </div>
  );
}

/** Screen 8 success: a check tile, the date, no confetti. */
function PassSuccess() {
  const app = useActions();
  const date = longDate(useApp((s) => s.me?.user.passExpiresAt ?? null));
  return (
    <Frame title="Get the Pass">
      <div className="flex flex-col items-start gap-3" role="status">
        <span
          aria-hidden="true"
          className="inline-flex size-12 items-center justify-center rounded-card bg-match-soft text-match-ink"
        >
          <CheckIcon width={24} height={24} />
        </span>
        <h2 className="font-display text-xl font-bold text-ink">
          {date ? `You're in until ${date}` : "You're in"}
        </h2>
        <p className="font-ui text-sm text-ink-2">
          {`${PLANS.pass.decodesPerDay} decodes a day, premium fit scoring and company response rates are on.`}
        </p>
      </div>
      <Button size="hero" onClick={() => app.back()}>
        Back to your job
      </Button>
    </Frame>
  );
}

/** Screen 8: the Pass offer in its entry variants, and the fair-use variant for Pass holders. */
function PassScreen() {
  const app = useActions();
  const gate = useApp((s) => s.gate);
  const me = useApp((s) => s.me);
  const checkout = useApp((s) => s.checkout);
  const isPass = me?.user.plan === "pass";
  const resetsAt = gate?.resetsAt ?? me?.usage.resetsAt;
  const left = countdown(resetsAt, new Date());
  const at = localTime(resetsAt);

  if (checkout.status === "paid") return <PassSuccess />;

  if (isPass) {
    // Fair use: the Pass day limit. No offer, they already have the Pass.
    const limit = me?.usage.limit ?? PLANS.pass.decodesPerDay;
    return (
      <Frame title="Daily limit">
        <h2 className="font-display text-xl font-bold text-ink">
          {`That's today's ${limit}.${left ? ` Resets in ${left}.` : ""}`}
        </h2>
        <p className="font-ui text-sm text-ink-2">
          {at ? `Your decodes reset at ${at} your time. ` : ""}
          The daily limit keeps tl;da fair for everyone. Your tracker and past decodes are still
          here.
        </p>
        <Button variant="secondary" onClick={() => app.back()}>
          Close
        </Button>
      </Frame>
    );
  }

  const free = me?.usage.limit ?? PLANS.free.decodesPerDay;
  const quota = gate?.headline === "quota";
  const headline =
    gate?.headline === "tailor"
      ? "Tailoring comes with the Pass"
      : quota
        ? `That's today's ${free} free decodes`
        : "Get the Pass";
  return (
    <Frame title="Get the Pass">
      <h2 className="font-display text-xl font-bold text-ink">{headline}</h2>
      {gate?.from ? <p className="font-ui text-sm text-ink-2">{LEDE[gate.from]}</p> : null}
      <Card emphasis aria-labelledby="pass-offer-title" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h3 id="pass-offer-title" className="font-display text-md font-semibold text-ink">
            Job Hunt Pass
          </h3>
          <p className="font-mono text-sm text-ink">
            <span className="text-xl font-semibold">{`$${PASS.priceCents / 100}`}</span>
            {` · ${PASS.days} days · one-time`}
          </p>
        </div>
        <ul className="flex flex-col gap-2">
          {BENEFITS.map((b) => (
            <li key={b} className="flex items-start gap-2 font-ui text-sm text-ink-2">
              <span aria-hidden="true" className="mt-0.5 flex-none text-match">
                <CheckIcon width={16} height={16} />
              </span>
              {b}
            </li>
          ))}
        </ul>
        <p className="font-ui text-sm font-semibold text-ink">No subscription. Nothing renews.</p>
        <CheckoutButton label="Get the Pass" size="hero" />
        <p className="font-ui text-xs text-graphite">Secure checkout by Stripe.</p>
      </Card>
      {quota && left ? (
        <p className="font-ui text-sm text-ink-2">{`Or wait: free decodes reset in ${left}.`}</p>
      ) : null}
    </Frame>
  );
}

function ClockTile() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-12 items-center justify-center rounded-card bg-skeleton text-ink"
    >
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** Screen 11: free decodes are paused (503 free_paused). Pass holders never see it. */
function PausedScreen() {
  const app = useActions();
  const gate = useApp((s) => s.gate);
  const me = useApp((s) => s.me);
  const error = useApp((s) => s.auth.error);
  const at = localTime(gate?.resetsAt);
  const remaining = me ? Math.max(0, me.usage.limit - me.usage.used) : null;
  return (
    <Frame title="Free tier paused">
      <ClockTile />
      <h2 className="font-display text-xl font-bold text-ink">Free decodes are busy today</h2>
      {at ? <p className="font-ui text-sm text-ink-2">{`Back at ${at} your time.`}</p> : null}
      {remaining !== null ? (
        <p className="font-ui text-sm text-ink-2">
          {`Your ${remaining} remaining free decode${remaining === 1 ? "" : "s"} today ${remaining === 1 ? "is" : "are"} kept.`}
        </p>
      ) : null}
      <section aria-label="While you wait" className="flex flex-col gap-2">
        <h3 className="font-ui text-sm font-bold text-ink">While you wait</h3>
        <Button variant="secondary" onClick={() => void app.openTracker()}>
          Your history
        </Button>
        <Button variant="secondary" onClick={() => void app.showExample()}>
          See an example decode
        </Button>
        {error ? (
          <p role="alert" className="font-ui text-sm text-flag-ink">
            {error}
          </p>
        ) : null}
      </section>
      <p className="font-ui text-sm text-ink-2">{"Pass holders aren't affected."}</p>
      <Button variant="highlight" onClick={() => app.getPass()}>
        Get the Pass
      </Button>
    </Frame>
  );
}

export function Gate({ kind }: { kind: "pass" | "paused" }) {
  return kind === "pass" ? <PassScreen /> : <PausedScreen />;
}
