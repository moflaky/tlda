import type { JobAnalysis, ResumeMatch } from "@tlda/shared";
import { Card } from "./Card";
import { RequirementRow } from "./RequirementRow";

export interface RequirementsCardProps {
  requirements: JobAnalysis["requirements"];
  /** Omit without a resume: MUST/NICE only, no icons. */
  matches?: ResumeMatch["requirements"];
}

/** "Requirements vs you" (musts first). */
export function RequirementsCard({ requirements, matches }: RequirementsCardProps) {
  const sorted = [...requirements].sort(
    (a, b) => Number(b.kind === "must") - Number(a.kind === "must"),
  );
  return (
    <Card aria-labelledby="requirements-title">
      <h2 id="requirements-title" className="font-display text-md font-semibold text-ink">
        {matches ? "Requirements vs you" : "Requirements"}
      </h2>
      <ul className="mt-2 flex flex-col">
        {sorted.map((r) => (
          <RequirementRow
            key={r.id}
            requirement={r}
            met={matches?.find((m) => m.id === r.id)?.met}
          />
        ))}
      </ul>
    </Card>
  );
}
