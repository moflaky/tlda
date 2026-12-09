import type { JobAnalysis, ResumeMatch } from "@tlda/shared";
import { Chip } from "./Chip";
import { CheckIcon, MinusIcon, BangIcon } from "./icons";

export type Requirement = JobAnalysis["requirements"][number];
export type MatchLevel = ResumeMatch["requirements"][number]["met"];

export interface RequirementRowProps {
  requirement: Requirement;
  /** Omit when there is no resume: MUST/NICE only, no icon. */
  met?: MatchLevel;
}

export function RequirementRow({ requirement, met }: RequirementRowProps) {
  const icon =
    met === "yes" ? (
      <span className="text-match-ink" role="img" aria-label="Match">
        <CheckIcon width={18} height={18} />
      </span>
    ) : met === "partial" ? (
      <span className="text-graphite" role="img" aria-label="Partial match">
        <MinusIcon width={18} height={18} />
      </span>
    ) : met === "no" ? (
      <span className="text-flag-ink" role="img" aria-label="Gap">
        <BangIcon width={18} height={18} />
      </span>
    ) : null;
  return (
    <li className="flex items-center gap-3 py-1">
      {met ? icon : null}
      <span className="min-w-0 flex-1 break-words font-ui text-md text-ink">
        {requirement.text}
        {met === "partial" ? <span className="text-graphite"> · partial</span> : null}
      </span>
      {requirement.kind === "must" ? (
        <Chip tone="ink">MUST</Chip>
      ) : (
        <Chip tone="outline">NICE</Chip>
      )}
    </li>
  );
}
