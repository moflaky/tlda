import type { JobAnalysis } from "@tlda/shared";
import { Card } from "./Card";
import { FlagChip } from "./FlagChip";

/** "Read between the lines". None found: "No red flags found. Nice." */
export function FlagsCard({ flags }: { flags: JobAnalysis["flags"] }) {
  return (
    <Card aria-labelledby="flags-title">
      <h2 id="flags-title" className="font-display text-md font-semibold text-ink">
        Read between the lines
      </h2>
      {flags.length === 0 ? (
        <p className="mt-2 font-ui text-sm text-ink-2">No red flags found. Nice.</p>
      ) : (
        <ul className="mt-1 flex flex-col">
          {flags.map((f) => (
            <FlagChip key={f.phrase} flag={f} />
          ))}
        </ul>
      )}
    </Card>
  );
}
