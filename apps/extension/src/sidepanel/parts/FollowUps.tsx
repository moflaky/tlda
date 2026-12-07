import { Button, FollowUpCard, MAX_FOLLOW_UPS } from "../../ui";
import { Label } from "./Shell";
import { useActions, useApp } from "../useApp";

/**
 * Screen 13: follow-up cards at the top of screens 4 and 9 while any are due. Same layout as the
 * ui FollowUpStack, composed here so each card can remove itself after its "Thanks" moment.
 */
export function FollowUps() {
  const app = useActions();
  const followUps = useApp((s) => s.followUps);
  if (followUps.length === 0) return null;
  const shown = followUps.slice(0, MAX_FOLLOW_UPS);
  const more = followUps.length - shown.length;
  return (
    <div className="flex flex-col gap-3">
      <Label>{`${followUps.length} follow-up${followUps.length === 1 ? "" : "s"}`}</Label>
      {shown.map((f, i) => (
        <FollowUpCard
          key={f.decodeId}
          followUp={f}
          emphasis={i === 0}
          onAnswer={(a) => void app.answerFollowUp(f, a)}
          onSnooze={() => void app.snoozeFollowUp(f)}
          onThanksDone={() => app.followUpThanksDone(f.decodeId)}
        />
      ))}
      {more > 0 ? (
        <Button variant="ghost" onClick={() => void app.openTracker()}>
          {`+ ${more} more in Tracker`}
        </Button>
      ) : null}
    </div>
  );
}
