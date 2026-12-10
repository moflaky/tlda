import { Chip } from "./Chip";

export interface PlanBadgeProps {
  plan: "free" | "pass";
  /** Pass only. */
  daysLeft?: number;
}

export function PlanBadge({ plan, daysLeft }: PlanBadgeProps) {
  if (plan === "pass") {
    return (
      <Chip tone="highlight">
        {daysLeft === undefined ? "Pass" : `Pass · ${daysLeft} days left`}
      </Chip>
    );
  }
  return <Chip tone="plain">Free</Chip>;
}
