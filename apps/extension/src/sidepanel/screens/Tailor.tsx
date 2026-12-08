import { PLANS, type TailorResult } from "@tlda/shared";
import { ApplyToast, Button, Card, Header, PlanBadge, Skeleton } from "../../ui";
import { cx, FOCUS } from "../../ui/cx";
import {
  copyAllText,
  tailorKey,
  TAILOR_KINDS,
  TAILOR_TONES,
  RESUME_OFF_COPY,
  RESUME_TOO_LONG_COPY,
  type TailorEntry,
  type TailorError,
  type TailorKind,
} from "../../state/tailor";
import { CopyButton } from "../parts/CopyButton";
import { Highlighted } from "../parts/Highlighted";
import { Label } from "../parts/Shell";
import { Tabs } from "../parts/Tabs";
import { localTime } from "../parts/time";
import { useActions, useApp } from "../useApp";

type Bullets = Extract<TailorResult, { kind: "bullets" }>;
type Letter = Extract<TailorResult, { kind: "cover_letter" }>;
type Questions = Extract<TailorResult, { kind: "interview_qs" }>;

const NOTE = "Brackets mark numbers only you know. We never invent metrics.";

function ToneChips() {
  const app = useActions();
  const tone = useApp((s) => s.tailor.tone);
  return (
    <div role="radiogroup" aria-label="Tone" className="flex gap-2">
      {TAILOR_TONES.map((t) => {
        const on = t.tone === tone;
        return (
          <button
            key={t.tone}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => app.setTailorTone(t.tone)}
            className={cx(
              "inline-flex min-h-touch flex-1 items-center justify-center rounded-chip border px-3 font-ui text-sm font-semibold",
              FOCUS,
              on
                ? "border-highlight bg-highlight text-ink"
                : "border-rule-strong bg-card text-ink-2 hover:bg-paper",
            )}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/** Errors sit above whatever result is already on screen. */
function ErrorLine({ error, hasResult }: { error: TailorError; hasResult: boolean }) {
  const app = useActions();
  const me = useApp((s) => s.me);
  if (error.kind === "busy") {
    return (
      <div
        role="status"
        className="flex flex-col gap-2 rounded-card border border-rule bg-card p-4 font-ui text-sm text-ink-2"
      >
        <p>Already working on it. This usually takes a few seconds.</p>
        <Button variant="secondary" size="compact" onClick={() => void app.loadTailor()}>
          Check again
        </Button>
      </div>
    );
  }
  if (error.kind === "quota") {
    const limit = me?.tailorUsage?.limit ?? PLANS.pass.tailorsPerDay;
    const at = localTime(error.resetsAt ?? me?.tailorUsage?.resetsAt);
    return (
      <p
        role="alert"
        className="rounded-card border border-rule bg-card p-4 font-ui text-sm text-ink"
      >
        {`You've used today's ${limit} tailors.${at ? ` Resets ${at}.` : ""}`}
      </p>
    );
  }
  const message =
    error.kind === "resume"
      ? RESUME_OFF_COPY
      : error.kind === "resume_long"
        ? RESUME_TOO_LONG_COPY
        : error.message;
  return (
    <div
      role="alert"
      className="flex flex-col gap-2 rounded-card border border-flag-soft bg-flag-soft p-4 font-ui text-sm text-flag-ink"
    >
      <p>{message}</p>
      {error.kind === "resume" || error.kind === "resume_long" ? (
        <Button variant="secondary" size="compact" onClick={() => app.openResume(true)}>
          {error.kind === "resume" ? "Re-import resume" : "Open resume"}
        </Button>
      ) : null}
      {!hasResult && error.kind === "failed" ? (
        <Button variant="secondary" size="compact" onClick={() => void app.loadTailor()}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

function BulletsPanel({
  result,
  entry,
  noRegen,
}: {
  result: Bullets;
  entry: TailorEntry;
  noRegen: boolean;
}) {
  const app = useActions();
  if (result.bullets.length === 0) {
    return (
      <Card className="flex flex-col gap-3">
        <p className="font-ui text-sm text-ink-2">
          We couldn&rsquo;t write any bullets we could stand behind from this resume. Nothing
          unsupported is shown. Try another tone or regenerate.
        </p>
        <Button
          variant="secondary"
          size="compact"
          loading={entry.regenerating === "all"}
          disabled={noRegen}
          onClick={() => void app.loadTailor({ regenerate: true })}
        >
          Regenerate
        </Button>
      </Card>
    );
  }
  return (
    <>
      <p className="font-ui text-sm text-ink-2">{NOTE}</p>
      <ul className="flex flex-col gap-3">
        {result.bullets.map((b, i) => (
          <li key={`${i}-${b.original}`}>
            <Card className="flex flex-col gap-3" aria-label={`Bullet ${i + 1}`}>
              <div className="flex flex-col gap-1">
                <Label>Yours</Label>
                <p className="font-ui text-sm text-graphite line-through">{b.original}</p>
              </div>
              <div className="flex flex-col gap-1">
                <Label>For this job</Label>
                <p className="font-ui text-sm text-ink">
                  <Highlighted text={b.rewritten} phrases={b.highlights} />
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  size="compact"
                  aria-label={`Regenerate bullet ${i + 1}`}
                  loading={entry.regenerating === i}
                  disabled={noRegen || entry.regenerating !== null}
                  onClick={() => void app.loadTailor({ regenerate: true, index: i })}
                >
                  Regenerate
                </Button>
                <CopyButton
                  text={b.rewritten}
                  label={`Copy bullet ${i + 1}`}
                  onCopied={() => app.tailorCopied()}
                />
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}

function LetterPanel({
  result,
  entry,
  noRegen,
}: {
  result: Letter;
  entry: TailorEntry;
  noRegen: boolean;
}) {
  const app = useActions();
  const key = useApp((s) => tailorKey(s.tailor.kind, s.tailor.tone));
  const draft = useApp((s) => s.tailor.drafts[key]);
  const text = draft ?? result.letter;
  return (
    <>
      <p className="font-ui text-sm text-ink-2">{NOTE}</p>
      <label className="flex flex-col gap-1">
        <Label>Cover letter</Label>
        <textarea
          value={text}
          onChange={(e) => app.setLetterDraft(e.target.value)}
          rows={14}
          className={cx(
            "w-full rounded-control border border-rule-strong bg-card p-3 font-ui text-sm text-ink",
            FOCUS,
          )}
        />
      </label>
      <div className="flex gap-2">
        <Button
          variant="ghost"
          size="compact"
          loading={entry.regenerating === "all"}
          disabled={noRegen}
          onClick={() => void app.loadTailor({ regenerate: true })}
        >
          Regenerate
        </Button>
        <CopyButton text={text} label="Copy cover letter" onCopied={() => app.tailorCopied()} />
      </div>
    </>
  );
}

function QuestionsPanel({
  result,
  entry,
  noRegen,
}: {
  result: Questions;
  entry: TailorEntry;
  noRegen: boolean;
}) {
  const app = useActions();
  return (
    <>
      <ul className="flex flex-col gap-3">
        {result.questions.map((q, i) => (
          <li key={`${i}-${q.question}`}>
            <Card className="flex flex-col gap-3" aria-label={`Question ${i + 1}`}>
              <p className="font-ui text-sm font-semibold text-ink">{q.question}</p>
              <div className="flex flex-col gap-1">
                <Label>Why they&rsquo;ll ask</Label>
                <p className="font-ui text-sm text-ink-2">{q.why}</p>
              </div>
              <div>
                <CopyButton
                  text={`${q.question}\n${q.why}`}
                  label={`Copy question ${i + 1}`}
                  onCopied={() => app.tailorCopied()}
                />
              </div>
            </Card>
          </li>
        ))}
      </ul>
      <Button
        variant="ghost"
        size="compact"
        loading={entry.regenerating === "all"}
        disabled={noRegen}
        onClick={() => void app.loadTailor({ regenerate: true })}
      >
        Regenerate
      </Button>
    </>
  );
}

function Loading() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      <p role="status" className="font-ui text-sm text-ink-2">
        Writing this for you. Usually under ten seconds.
      </p>
      {[0, 1, 2].map((i) => (
        <Card key={i}>
          <Skeleton lines={3} />
        </Card>
      ))}
    </div>
  );
}

function Panel({ kind }: { kind: TailorKind }) {
  const key = useApp((s) => tailorKey(s.tailor.kind, s.tailor.tone));
  const entry = useApp((s) => s.tailor.entries[key]);
  if (!entry) return <Loading />;
  const result = entry.result;
  const noRegen = entry.error?.kind === "quota";
  return (
    <>
      {entry.error ? <ErrorLine error={entry.error} hasResult={result !== null} /> : null}
      {entry.loading ? <Loading /> : null}
      {result && result.kind === kind ? (
        result.kind === "bullets" ? (
          <BulletsPanel result={result} entry={entry} noRegen={noRegen} />
        ) : result.kind === "cover_letter" ? (
          <LetterPanel result={result} entry={entry} noRegen={noRegen} />
        ) : (
          <QuestionsPanel result={result} entry={entry} noRegen={noRegen} />
        )
      ) : null}
    </>
  );
}

/** Screen 7: Tailor (Pass). Tabs per kind, a tone, and the "Applied?" toast after a copy. */
export function Tailor() {
  const app = useActions();
  const decode = useApp((s) => s.decode);
  const kind = useApp((s) => s.tailor.kind);
  const key = useApp((s) => tailorKey(s.tailor.kind, s.tailor.tone));
  const entry = useApp((s) => s.tailor.entries[key]);
  const draft = useApp((s) => s.tailor.drafts[key]);
  const toast = useApp((s) => s.tailor.toast);
  if (!decode) return null;
  const company = decode.job?.company ?? decode.company;
  const result = entry?.result;
  const bullets = result?.kind === "bullets" && result.bullets.length > 0 ? result : null;

  return (
    <div className="mx-auto flex min-h-screen max-w-panel flex-col bg-paper">
      <Header
        variant="back"
        title={`Tailor for ${company ?? decode.title}`}
        backLabel="Back to results"
        onBack={() => app.back("results")}
        action={
          <span className="flex min-w-touch items-center justify-end">
            <PlanBadge plan="pass" />
          </span>
        }
      />
      <main className="flex flex-1 flex-col gap-4 p-5">
        <Tabs
          label="What to tailor"
          tabs={TAILOR_KINDS.map((k) => ({ id: k.kind, label: k.label }))}
          value={kind}
          onChange={(k) => app.setTailorKind(k)}
        >
          <ToneChips />
          <Panel kind={kind} />
        </Tabs>
      </main>
      {bullets || toast ? (
        <footer className="sticky bottom-0 flex flex-col items-center gap-3 border-t border-rule bg-card p-4">
          {toast ? (
            <ApplyToast
              company={company ?? "this job"}
              onYes={() => void app.confirmTailorApplied()}
              onDismiss={() => app.dismissTailorToast()}
            />
          ) : null}
          {bullets ? (
            <CopyButton
              variant="primary"
              className="w-full"
              text={copyAllText(bullets, draft)}
              label={`Copy all ${bullets.bullets.length} bullets`}
              onCopied={() => app.tailorCopied()}
            >
              {`Copy all ${bullets.bullets.length} bullets`}
            </CopyButton>
          ) : null}
        </footer>
      ) : null}
    </div>
  );
}
