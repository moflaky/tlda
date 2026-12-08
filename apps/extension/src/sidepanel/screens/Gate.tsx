import { Button, Header } from "../../ui";
import { useActions, useApp } from "../useApp";

function resetText(resetsAt?: string): string | null {
  if (!resetsAt) return null;
  const d = new Date(resetsAt);
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

const HEADLINE = {
  quota: "That's today's free decodes",
  tailor: "Tailoring comes with the Pass",
  paused: "Free decodes are busy today",
} as const;

/** Purchase action + waiting/success states. P2-04 replaces the surrounding screen. */
function PassCheckout() {
  const app = useActions();
  const checkout = useApp((s) => s.checkout);
  const until = useApp((s) => s.me?.user.passExpiresAt ?? null);
  const busy = checkout.status === "opening" || checkout.status === "waiting";
  if (checkout.status === "paid") {
    const date = until
      ? new Date(until).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
      : null;
    return (
      <p role="status" className="font-ui text-sm font-semibold text-match">
        {date ? `You're in until ${date}.` : "You're in."}
      </p>
    );
  }
  return (
    <section aria-label="Job Hunt Pass" className="flex flex-col gap-2">
      <Button variant="highlight" disabled={busy} onClick={() => void app.startCheckout()}>
        {checkout.status === "opening" ? "Opening checkout…" : "Get the Pass"}
      </Button>
      {checkout.status === "waiting" ? (
        <p role="status" className="font-ui text-sm text-ink-2">
          Waiting for payment…
        </p>
      ) : null}
      {checkout.status === "timeout" ? (
        <p role="status" className="font-ui text-sm text-ink-2">
          Still waiting? If you paid, reopen tl;da in a minute and your Pass will show up.
        </p>
      ) : null}
      {checkout.status === "error" && checkout.error ? (
        <p role="alert" className="font-ui text-sm text-flag-ink">
          {checkout.error}
        </p>
      ) : null}
    </section>
  );
}

/** Screens 8 and 11: placeholders that show the API code and when it resets. */
export function Gate({ kind }: { kind: "pass" | "paused" }) {
  const app = useActions();
  const gate = useApp((s) => s.gate);
  const error = useApp((s) => s.auth.error);
  const reset = resetText(gate?.resetsAt);
  const headline =
    kind === "paused"
      ? HEADLINE.paused
      : HEADLINE[gate?.headline === "tailor" ? "tailor" : "quota"];
  return (
    <div className="mx-auto flex min-h-screen max-w-panel flex-col bg-paper">
      <Header
        variant="back"
        title={kind === "pass" ? "Get the Pass" : "Free tier paused"}
        onBack={() => app.back()}
      />
      <main className="flex flex-1 flex-col gap-4 p-5">
        <h2 className="font-display text-xl font-bold text-ink">{headline}</h2>
        {reset ? (
          <p className="font-ui text-sm text-ink-2">{`Resets at ${reset} your time.`}</p>
        ) : null}
        <p className="font-mono text-xs text-graphite">
          {`code: ${gate?.code ?? "unknown"}${gate?.resetsAt ? ` · resetsAt: ${gate.resetsAt}` : ""}`}
        </p>
        <p className="font-ui text-sm text-ink-2">
          {kind === "pass"
            ? "The full Pass screen arrives in P2-04. Checkout works now."
            : "Pass holders aren't affected. Your remaining free decodes are kept."}
        </p>
        {kind === "pass" ? <PassCheckout /> : null}
        {kind === "paused" ? (
          <section aria-label="While you wait" className="flex flex-col gap-2">
            <h3 className="font-ui text-sm font-bold text-ink">While you wait</h3>
            <Button variant="secondary" onClick={() => app.go("tracker")}>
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
        ) : null}
        <Button variant="secondary" onClick={() => app.back()}>
          Close
        </Button>
      </main>
    </div>
  );
}
