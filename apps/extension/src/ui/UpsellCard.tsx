import { Button } from "./Button";
import { Chip } from "./Chip";

export interface UpsellCardProps {
  /** Title uses the first gap: "Close the {gap} gap". */
  gap?: string;
  /** Free: opens the Pass screen. Pass holders: goes straight to Tailor. */
  onAction: () => void;
}

export function UpsellCard({ gap, onAction }: UpsellCardProps) {
  return (
    <section
      aria-label="Tailor my resume"
      className="rounded-card border border-ink bg-ink p-4 text-card"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-md font-semibold">
          {gap ? `Close the ${gap} gap` : "Close the gaps"}
        </h2>
        <Chip tone="highlight" className="text-xs">
          PASS
        </Chip>
      </div>
      <p className="mt-2 font-ui text-sm text-rule-strong">
        Get resume bullets rewritten for this job, plus a cover letter that addresses the gap.
      </p>
      <Button variant="highlight" className="mt-3 w-full" onClick={onAction}>
        Tailor my resume
      </Button>
    </section>
  );
}
