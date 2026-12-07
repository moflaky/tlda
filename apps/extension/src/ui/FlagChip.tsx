import type { JobAnalysis } from "@tlda/shared";
import { Chip, type ChipTone } from "./Chip";
import { BangIcon, CheckIcon } from "./icons";

export type Flag = JobAnalysis["flags"][number];

const TONE: Record<Flag["severity"], ChipTone> = {
  high: "flag",
  warn: "flag",
  positive: "match",
  info: "outline",
};

/** Quoted phrase chip with its plain-English meaning below. */
export function FlagChip({ flag }: { flag: Flag }) {
  const icon =
    flag.severity === "positive" ? (
      <CheckIcon width={12} height={12} />
    ) : flag.severity === "info" ? null : (
      <BangIcon width={12} height={12} />
    );
  return (
    <li className="py-2">
      <Chip tone={TONE[flag.severity]} className="text-sm">
        {icon}
        <span>{`“${flag.phrase}”`}</span>
      </Chip>
      <p className="mt-1 font-ui text-sm text-ink-2">{flag.meaning}</p>
    </li>
  );
}
