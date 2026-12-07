import type { FollowUp } from "@tlda/shared";
import { useEffect, useRef, useState } from "react";
import { Button, IconButton } from "./Button";
import { Card } from "./Card";
import { CloseIcon } from "./icons";

export type FollowUpAnswer = "interviewing" | "rejected" | "nothing";
export const MAX_FOLLOW_UPS = 3;
export const THANKS_MS = 2000;
const DAY_MS = 86_400_000;

export function daysSince(iso: string, now: Date): number {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : Math.max(0, Math.floor((now.getTime() - t) / DAY_MS));
}

export interface FollowUpCardProps {
  followUp: FollowUp;
  /** Injected for tests and the gallery. */
  now?: Date;
  /** The first card in a stack gets the ink border. */
  emphasis?: boolean;
  onAnswer: (answer: FollowUpAnswer) => void;
  /** Dismiss x: snoozes 3 days. */
  onSnooze: () => void;
  /** Called after the 2 s "Thanks" confirmation so the host can remove the card. */
  onThanksDone?: () => void;
}

export function FollowUpCard({
  followUp,
  now = new Date(),
  emphasis = false,
  onAnswer,
  onSnooze,
  onThanksDone,
}: FollowUpCardProps) {
  const [thanks, setThanks] = useState(false);
  const done = useRef(onThanksDone);
  done.current = onThanksDone;
  useEffect(() => {
    if (!thanks) return;
    const t = setTimeout(() => done.current?.(), THANKS_MS);
    return () => clearTimeout(t);
  }, [thanks]);

  const company = followUp.company ?? "the company";
  const n = daysSince(followUp.appliedAt, now);
  const day21 = followUp.dayMark === 21;
  const answer = (a: FollowUpAnswer) => {
    onAnswer(a);
    setThanks(true);
  };

  if (thanks) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-card bg-highlight-soft px-4 py-3 font-ui text-sm text-ink-2"
      >
        <b className="text-ink">Thanks, that helps the next person</b>
      </div>
    );
  }
  return (
    <Card aria-label={`Follow up with ${company}`} emphasis={emphasis} className="relative">
      <IconButton
        aria-label="Snooze 3 days"
        className="absolute right-1 top-1 text-graphite"
        onClick={onSnooze}
      >
        <CloseIcon width={16} height={16} />
      </IconButton>
      <div className="flex flex-col gap-3">
        <div className="pr-6">
          <p className="font-display text-md font-semibold text-ink">
            {day21 ? `Any news from ${company}?` : `Heard back from ${company}?`}
          </p>
          <p className="mt-1 font-ui text-sm text-ink-2">
            {`${followUp.title} · applied ${n} day${n === 1 ? "" : "s"} ago`}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Button
            variant="secondary"
            size="compact"
            className="border-match-soft bg-match-soft text-match-ink"
            onClick={() => answer("interviewing")}
          >
            Interview
          </Button>
          <Button
            variant="secondary"
            size="compact"
            className="border-rule-strong"
            onClick={() => answer("rejected")}
          >
            Rejected
          </Button>
          <Button
            variant="secondary"
            size="compact"
            className="border-rule-strong"
            onClick={() => answer("nothing")}
          >
            {day21 ? "No response" : "Nothing yet"}
          </Button>
        </div>
      </div>
    </Card>
  );
}

export interface FollowUpStackProps extends Omit<
  FollowUpCardProps,
  "followUp" | "onAnswer" | "onSnooze" | "emphasis"
> {
  followUps: FollowUp[];
  onAnswer: (followUp: FollowUp, answer: FollowUpAnswer) => void;
  onSnooze: (followUp: FollowUp) => void;
  onOpenTracker: () => void;
}

/** Up to 3 cards, then "+ N more in Tracker". */
export function FollowUpStack({
  followUps,
  onAnswer,
  onSnooze,
  onOpenTracker,
  ...rest
}: FollowUpStackProps) {
  const shown = followUps.slice(0, MAX_FOLLOW_UPS);
  const more = followUps.length - shown.length;
  return (
    <div className="flex flex-col gap-3">
      <p className="font-mono text-xs font-semibold uppercase text-graphite">
        {followUps.length} follow-up{followUps.length === 1 ? "" : "s"}
      </p>
      {shown.map((f, i) => (
        <FollowUpCard
          key={f.decodeId}
          followUp={f}
          emphasis={i === 0}
          {...rest}
          onAnswer={(a) => onAnswer(f, a)}
          onSnooze={() => onSnooze(f)}
        />
      ))}
      {more > 0 ? (
        <Button variant="ghost" onClick={onOpenTracker}>
          {`+ ${more} more in Tracker`}
        </Button>
      ) : null}
    </div>
  );
}
