import { useRef, useState } from "react";
import { LIMITS } from "@tlda/shared";
import { Button, Header } from "../../ui";
import { cx, FOCUS } from "../../ui/cx";
import { LockIcon, SpinnerIcon } from "../../ui/icons";
import { Label } from "../parts/Shell";
import { useActions, useApp } from "../useApp";

/** Screen 2: add your resume (upload, drag-drop or paste). */
export function ResumeScreen() {
  const app = useActions();
  const ui = useApp((s) => s.resumeUi);
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const pick = (file: File | undefined) => file && void app.importResume({ file });

  return (
    <div className="mx-auto flex min-h-screen max-w-panel flex-col bg-paper">
      <Header
        variant="back"
        title="Step 1 of 2"
        backLabel="Back"
        onBack={() => app.back()}
        action={
          ui.fromSettings ? undefined : (
            <Button variant="ghost" size="compact" onClick={() => app.skipResume()}>
              Skip
            </Button>
          )
        }
      />
      <main className="flex flex-1 flex-col gap-4 p-5">
        <h2 className="font-display text-xl font-bold text-ink">
          Add your resume to get a fit score
        </h2>
        <p className="font-ui text-sm text-ink-2">
          Without it you still get the decode, just no match score or gaps.
        </p>

        {ui.mode === "drop" ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              app.setDragOver(true);
            }}
            onDragLeave={() => app.setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              pick(e.dataTransfer.files[0]);
            }}
            data-drag-over={ui.dragOver || undefined}
            className={cx(
              "flex flex-col items-center gap-2 rounded-card border-2 p-6 text-center font-ui text-sm",
              ui.dragOver
                ? "border-dashed border-ink bg-highlight-soft"
                : "border-dashed border-rule-strong bg-card",
            )}
          >
            {ui.parsing ? (
              <p role="status" className="flex items-center gap-2 text-ink">
                <SpinnerIcon width={18} height={18} /> Reading your resume…
              </p>
            ) : (
              <>
                <p className="font-semibold text-ink">Drop a PDF or DOCX</p>
                <p className="text-graphite">
                  or{" "}
                  <button
                    type="button"
                    onClick={() => input.current?.click()}
                    className={cx("min-h-touch rounded-control font-semibold text-match", FOCUS)}
                  >
                    browse files
                  </button>{" "}
                  · max 2 MB
                </p>
              </>
            )}
            <input
              ref={input}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              aria-label="Resume file"
              className="sr-only"
              onChange={(e) => {
                pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <label htmlFor="resume-paste">
              <Label>Resume text</Label>
            </label>
            <textarea
              id="resume-paste"
              value={text}
              maxLength={LIMITS.resumeMaxChars}
              rows={10}
              onChange={(e) => setText(e.target.value)}
              className="rounded-card border border-rule-strong bg-card p-3 font-ui text-sm text-ink focus-visible:outline-none focus-visible:shadow-focus"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-xs text-graphite">
                {`${text.length.toLocaleString("en-US")} / ${LIMITS.resumeMaxChars.toLocaleString("en-US")}`}
              </span>
              <Button
                loading={ui.parsing}
                disabled={text.trim().length === 0}
                onClick={() => void app.importResume({ text })}
              >
                Save
              </Button>
            </div>
          </div>
        )}

        {ui.error ? (
          <p role="alert" className="font-ui text-sm text-flag-ink">
            {ui.error}
          </p>
        ) : null}

        {ui.mode === "drop" ? (
          <>
            <p className="text-center font-ui text-xs text-graphite">or</p>
            <Button variant="secondary" onClick={() => app.setResumeMode("paste")}>
              Paste resume text
            </Button>
          </>
        ) : (
          <Button variant="ghost" onClick={() => app.setResumeMode("drop")}>
            Upload a file instead
          </Button>
        )}

        <div className="flex items-start gap-3 rounded-card border border-rule bg-card p-4 font-ui text-xs text-ink-2">
          <LockIcon width={16} height={16} />
          <p>
            Parsed in your browser and stored only on this device. We send it with each decode and
            never save it on our servers.
          </p>
        </div>
      </main>
    </div>
  );
}
