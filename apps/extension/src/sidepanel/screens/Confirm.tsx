import { useState } from "react";
import { Button, Card, Header } from "../../ui";
import { cx, FOCUS } from "../../ui/cx";
import { Label } from "../parts/Shell";
import { useActions, useApp } from "../useApp";

const input =
  "min-h-touch w-full rounded-control border border-rule-strong bg-card px-3 font-ui text-sm text-ink focus-visible:outline-none focus-visible:shadow-focus";

/** Screen 3: confirm what we read. Title, years and skills are editable. */
export function Confirm() {
  const app = useActions();
  const resume = useApp((s) => s.resume);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  if (!resume) return null;
  const nothing = resume.title === null && resume.yearsExperience === null;
  const words = resume.text.split(/\s+/).filter(Boolean).length;

  const addSkill = () => {
    const v = draft.trim();
    if (v && !resume.skills.includes(v)) void app.editResume({ skills: [...resume.skills, v] });
    setDraft("");
    setAdding(false);
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-panel flex-col bg-paper">
      <Header variant="back" title="Step 2 of 2" onBack={() => app.back("resume")} />
      <main className="flex flex-1 flex-col gap-4 p-5">
        <h2 className="font-display text-xl font-bold text-ink">Here&rsquo;s what we read</h2>
        <Card className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-ui text-sm font-semibold text-ink">
              {resume.fileName ?? "Pasted text"}
            </p>
            <p className="font-ui text-xs text-graphite">{`${words.toLocaleString("en-US")} words`}</p>
          </div>
          <Button variant="secondary" size="compact" onClick={() => app.openResume(false)}>
            Replace
          </Button>
        </Card>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <Label>Current title</Label>
            <input
              className={input}
              value={resume.title ?? ""}
              placeholder={nothing ? "Not found, add it" : "Add it"}
              onChange={(e) => void app.editResume({ title: e.target.value || null })}
            />
          </label>
          <label className="flex flex-col gap-1">
            <Label>Experience (years)</Label>
            <input
              className={input}
              inputMode="decimal"
              value={resume.yearsExperience ?? ""}
              placeholder="Not found, add it"
              onChange={(e) => {
                const n = parseFloat(e.target.value);
                void app.editResume({ yearsExperience: Number.isFinite(n) ? n : null });
              }}
            />
          </label>
        </div>

        <div className="flex flex-col gap-2">
          <Label>Top skills (tap × to remove, + to add)</Label>
          <ul className="flex flex-wrap gap-2">
            {resume.skills.map((s) => (
              <li
                key={s}
                className="inline-flex items-center gap-1 rounded-chip border border-rule-strong bg-card pl-3 font-ui text-xs font-semibold text-ink"
              >
                {s}
                <button
                  type="button"
                  aria-label={`Remove ${s}`}
                  onClick={() =>
                    void app.editResume({ skills: resume.skills.filter((x) => x !== s) })
                  }
                  className={cx("min-h-touch min-w-touch rounded-chip", FOCUS)}
                >
                  {"×"}
                </button>
              </li>
            ))}
            <li>
              {adding ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    addSkill();
                  }}
                >
                  <input
                    autoFocus
                    aria-label="New skill"
                    className={cx(input, "w-36")}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={addSkill}
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAdding(true)}
                  className={cx(
                    "min-h-touch rounded-chip border border-dashed border-rule-strong px-3 font-ui text-xs font-semibold text-match",
                    FOCUS,
                  )}
                >
                  + Add
                </button>
              )}
            </li>
          </ul>
        </div>

        <p className="rounded-card bg-highlight-soft p-3 font-ui text-sm text-ink-2">
          <b className="text-ink">You&rsquo;re set.</b> Open a job on LinkedIn, Indeed, Greenhouse,
          Lever, Ashby or Workday and click the <b className="text-ink">Decode</b> pill, or press{" "}
          <b className="text-ink">Alt+Shift+D</b>.
        </p>
        <Button size="hero" onClick={() => app.confirmResume()}>
          Looks right
        </Button>
      </main>
    </div>
  );
}
