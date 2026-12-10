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
      <CheckIcon width={12} height={12} className="flex-none" />
    ) : flag.severity === "info" ? null : (
      <BangIcon width={12} height={12} className="flex-none" />
    );
  return (
    <li className="py-2">
      {/* A long quoted phrase wraps inside the chip; the radius stays a pill for one line and softens for several. */}
      <Chip tone={TONE[flag.severity]} className="max-w-full !rounded-card text-left text-sm">
        {icon}
        <span className="min-w-0 break-words">{`“${flag.phrase}”`}</span>
      </Chip>
      <p className="mt-1 font-ui text-sm text-ink-2">{flag.meaning}</p>
    </li>
  );
}
