import { useState } from "react";
import { Button, PlanBadge, Wordmark } from "../../ui";
import { useActions, useApp } from "../useApp";
import { GoogleButton } from "../parts/GoogleButton";

const LINES: Array<[string, string, string]> = [
  ["01", "Fit score", " with the evidence"],
  ["02", "Must-haves", " vs nice-to-haves"],
  ["03", "Red flags", " and salary, in plain English"],
];

/** Screen 1. Google sign-in via the Worker-hosted page; "Continue (dev)" (POST /auth/dev) only in dev builds. */
export function Welcome({ devAuth }: { devAuth: boolean }) {
  const app = useActions();
  const { signingIn, error } = useApp((s) => s.auth);
  const notice = useApp((s) => s.notice);
  const [email, setEmail] = useState("dev@example.com");
  const [pass, setPass] = useState(false);
  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <header className="flex min-h-touch items-center justify-between border-b border-rule bg-card px-4 py-1">
        <Wordmark className="text-lg" />
        <PlanBadge plan="free" />
      </header>
      <main className="flex flex-1 flex-col gap-6 px-5 py-8">
        <h1 className="font-display text-3xl font-bold text-ink">
          Too long?
          <br />
          We{" "}
          <span className="hl-mark">read it</span>
          .
        </h1>
        {notice ? (
          <p role="status" className="rounded-card bg-flag-soft p-3 font-ui text-sm text-flag-ink">
            {notice}
          </p>
        ) : null}
        <ol className="flex flex-col gap-3 font-ui text-sm text-ink">
          {LINES.map(([n, bold, rest]) => (
            <li key={n} className="flex gap-3">
              <span className="font-mono text-sm font-semibold text-match">{n}</span>
              <span>
                <b>{bold}</b>
                {rest}
              </span>
            </li>
          ))}
        </ol>
        <GoogleButton loading={signingIn} onClick={() => void app.signInWithGoogle()} />
        {__TLDA_DEV__ && devAuth ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void app.signIn(email, pass);
            }}
          >
            <label className="flex flex-col gap-1 font-ui text-sm text-ink-2">
              Dev email
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-touch rounded-control border border-rule-strong bg-card px-3 text-ink focus-visible:outline-none focus-visible:shadow-focus"
              />
            </label>
            <label className="flex min-h-touch items-center gap-2 font-ui text-sm text-ink-2">
              <input
                type="checkbox"
                checked={pass}
                onChange={(e) => setPass(e.target.checked)}
                className="size-5 accent-ink"
              />
              Sign in with a Pass
            </label>
            <Button type="submit" variant="secondary" size="lg" loading={signingIn}>
              {signingIn ? "Signing in…" : "Continue (dev)"}
            </Button>
          </form>
        ) : null}
        {error ? (
          <p role="alert" className="font-ui text-sm text-flag-ink">
            {error}
          </p>
        ) : null}
        <Button
          variant="secondary"
          size="lg"
          disabled={signingIn}
          onClick={() => void app.showExample()}
        >
          See an example decode
        </Button>
        <p className="font-ui text-xs text-graphite">
          Free: 5 decodes a day. No card needed.
        </p>
      </main>
    </div>
  );
}
