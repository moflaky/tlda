import { PASS, PLANS } from "@tlda/shared";
import { Button, Card, Header, PlanBadge, UsageMeter } from "../../ui";
import { daysLeft } from "../parts/brand";
import { CheckoutButton } from "../parts/PassCheckout";
import { Toggle } from "../parts/Shell";
import { longDate } from "../parts/time";
import { useActions, useApp } from "../useApp";

function CardTitle({ id, children }: { id: string; children: string }) {
  return (
    <h2 id={id} className="font-display text-md font-semibold text-ink">
      {children}
    </h2>
  );
}

/** The Account card: plan, days left and "Extend 60 days" for Pass; usage meter and the offer for Free. */
function AccountCard() {
  const app = useActions();
  const me = useApp((s) => s.me);
  const checkout = useApp((s) => s.checkout);
  const pass = me?.user.plan === "pass";
  const left = daysLeft(me?.user.passExpiresAt ?? null, new Date());
  const until = longDate(me?.user.passExpiresAt);
  return (
    <Card className="flex flex-col gap-3" aria-labelledby="account-title">
      <div className="flex items-center justify-between gap-3">
        <CardTitle id="account-title">Account</CardTitle>
        <PlanBadge plan={pass ? "pass" : "free"} daysLeft={pass ? left : undefined} />
      </div>
      <div className="flex flex-col">
        <p className="font-ui text-sm text-ink">{me?.user.email ?? ""}</p>
        <p className="font-ui text-xs text-graphite">Signed in with Google</p>
      </div>
      {me ? (
        pass ? (
          <>
            <UsageMeter
              used={me.usage.used}
              limit={me.usage.limit}
              caption={`${me.usage.used} of ${me.usage.limit} decodes used today`}
            />
            <p className="font-ui text-sm text-ink-2">
              {checkout.status === "paid" && until
                ? `Extended. You're in until ${until}.`
                : `${left ?? 0} days left${until ? ` · until ${until}` : ""}.`}
            </p>
            <CheckoutButton label={`Extend ${PASS.days} days`} variant="secondary" />
          </>
        ) : (
          <>
            <UsageMeter
              used={me.usage.used}
              limit={me.usage.limit}
              onGetPass={() => app.getPass("meter")}
            />
            <p className="font-ui text-xs text-graphite">
              {`The Pass is $${PASS.priceCents / 100} for ${PASS.days} days, one time. It raises the limit to ${PLANS.pass.decodesPerDay} a day.`}
            </p>
          </>
        )
      ) : null}
    </Card>
  );
}

/** Screen 10: Settings and Account. */
export function Settings() {
  const app = useActions();
  const settings = useApp((s) => s.settings);
  const resume = useApp((s) => s.resume);
  const me = useApp((s) => s.me);
  const sharing = useApp((s) => s.sharing);
  return (
    <div className="mx-auto flex min-h-screen max-w-panel flex-col bg-paper">
      <Header variant="back" title="Settings" onBack={() => app.back()} />
      <main className="flex flex-1 flex-col gap-4 p-5">
        <AccountCard />

        <Card className="flex flex-col gap-2" aria-labelledby="resume-title">
          <CardTitle id="resume-title">Resume</CardTitle>
          <p className="font-ui text-sm text-ink-2">
            {resume ? (resume.fileName ?? "Pasted text") : "No resume added."}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="compact" onClick={() => app.openResume(true)}>
              {resume ? "Replace" : "Add resume"}
            </Button>
            {resume ? (
              <Button variant="ghost" size="compact" onClick={() => void app.removeResume()}>
                Remove
              </Button>
            ) : null}
          </div>
        </Card>

        <Card className="flex flex-col gap-1" aria-labelledby="sharing-title">
          <CardTitle id="sharing-title">Sharing</CardTitle>
          <Toggle
            label="Share my outcomes anonymously"
            hint="Only counts like “38 applied, 4 heard back” per company, never your name or resume."
            checked={me?.user.shareOutcomes ?? true}
            disabled={!me || sharing.saving}
            onChange={(v) => void app.setShareOutcomes(v)}
          />
          {sharing.error ? (
            <p role="alert" className="font-ui text-sm text-flag-ink">
              {sharing.error}
            </p>
          ) : null}
        </Card>

        <Card className="flex flex-col gap-1" aria-labelledby="behavior-title">
          <CardTitle id="behavior-title">Behavior</CardTitle>
          <Toggle
            label="Show Decode pill on job pages"
            checked={settings.showPill}
            onChange={(v) => void app.setSetting({ showPill: v })}
          />
          <Toggle
            label="Ask “Applied?” when I click Apply"
            checked={settings.askApplied}
            onChange={(v) => void app.setSetting({ askApplied: v })}
          />
          <Toggle
            label="Auto-decode when the panel opens"
            hint="Off by default: it spends a decode."
            checked={settings.autoDecode}
            onChange={(v) => void app.setSetting({ autoDecode: v })}
          />
          <div className="flex items-center justify-between gap-3">
            <p className="font-ui text-sm text-ink">
              Shortcut <span className="font-mono text-xs text-graphite">Alt+Shift+D</span>
            </p>
            <Button variant="ghost" size="compact" onClick={() => void app.openShortcuts()}>
              Change shortcut
            </Button>
          </div>
        </Card>

        <Card className="flex flex-col gap-2" aria-labelledby="privacy-title">
          <CardTitle id="privacy-title">Privacy</CardTitle>
          <p className="font-ui text-xs text-graphite">
            Your resume stays in this browser and is never stored on our servers.
          </p>
          {/* Both need API routes that arrive with account actions (P2-10). */}
          <Button variant="secondary" size="compact" disabled>
            Clear history
          </Button>
          <Button variant="secondary" size="compact" disabled>
            Delete account and all data
          </Button>
          <p className="font-ui text-xs text-graphite">
            Clearing history and deleting your account aren&rsquo;t available yet.
          </p>
        </Card>

        <Button variant="secondary" onClick={() => void app.signOut()}>
          Sign out
        </Button>
      </main>
    </div>
  );
}
