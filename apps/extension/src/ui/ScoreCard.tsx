import type { ResumeMatch } from "@tlda/shared";
import type { ReactNode } from "react";
import { Card } from "./Card";
import { Button } from "./Button";
import { ScoreRing } from "./ScoreRing";

export interface ScoreCardProps {
  /** null = no resume: the ring is replaced by an "Add your resume" card. */
  match: Pick<ResumeMatch, "score" | "verdict" | "verdictDetail"> | null;
  /** The StatusMenu chip, rendered under the verdict. */
  status?: ReactNode;
  onAddResume?: () => void;
}

/** Results card 1: ring + verdict + detail + status chip. */
export function ScoreCard({ match, status, onAddResume }: ScoreCardProps) {
  if (!match) {
    return (
      <Card className="flex flex-col gap-2 p-4">
        <h2 className="font-display text-lg font-bold text-ink">
          Add your resume to get a fit score
        </h2>
        <p className="font-ui text-sm text-ink-2">
          You still get the decode: requirements, red flags and salary.
        </p>
        {onAddResume ? (
          <Button variant="secondary" className="self-start" onClick={onAddResume}>
            Add resume
          </Button>
        ) : null}
        {status}
      </Card>
    );
  }
  return (
    <Card className="flex items-center gap-4 p-4">
      <ScoreRing score={match.score} size={96} />
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="font-display text-lg font-bold text-ink">{match.verdict}</h2>
        <p className="font-ui text-sm text-ink-2">{match.verdictDetail}</p>
        {status}
      </div>
    </Card>
  );
}
