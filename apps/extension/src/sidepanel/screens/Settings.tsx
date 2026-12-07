import { Button, Card, Header } from "../../ui";
import { Toggle } from "../parts/Shell";
import { useActions, useApp } from "../useApp";

/** Minimal settings: the P1-15 behavior toggles, resume, sign out. */
export function Settings() {
  const app = useActions();
  const settings = useApp((s) => s.settings);
  const resume = useApp((s) => s.resume);
  const email = useApp((s) => s.me?.user.email);
  return (
    <div className="mx-auto flex min-h-screen max-w-panel flex-col bg-paper">
      <Header variant="back" title="Settings" onBack={() => app.back()} />
      <main className="flex flex-1 flex-col gap-4 p-5">
        {email ? <p className="font-ui text-sm text-ink-2">{email}</p> : null}
        <Card className="flex flex-col gap-1" aria-labelledby="behavior-title">
          <h2 id="behavior-title" className="font-display text-md font-semibold text-ink">
            Behavior
          </h2>
          <Toggle
            label="Ask “Applied?” when I click Apply"
            checked={settings.askApplied}
            onChange={(v) => void app.setSetting({ askApplied: v })}
          />
          <Toggle
            label="Show Decode pill on job pages"
            checked={settings.showPill}
            onChange={(v) => void app.setSetting({ showPill: v })}
          />
          <Toggle
            label="Auto-decode when the panel opens"
            hint="Off by default: it spends a decode."
            checked={settings.autoDecode}
            onChange={(v) => void app.setSetting({ autoDecode: v })}
          />
          <p className="font-ui text-xs text-graphite">Keyboard shortcut: Alt+Shift+D</p>
        </Card>
        <Card className="flex flex-col gap-2" aria-labelledby="resume-title">
          <h2 id="resume-title" className="font-display text-md font-semibold text-ink">
            Resume
          </h2>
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
        <Button variant="secondary" onClick={() => void app.signOut()}>
          Sign out
        </Button>
      </main>
    </div>
  );
}
