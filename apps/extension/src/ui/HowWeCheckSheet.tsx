import { useEffect, useRef } from "react";
import { Button } from "./Button";
import { Card } from "./Card";

/** Short explainer behind the "How we check" link. Escape closes. */
export function HowWeCheckSheet({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <Card
      role="dialog"
      aria-modal="false"
      aria-labelledby="how-we-check-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <h2
        id="how-we-check-title"
        ref={ref}
        tabIndex={-1}
        className="font-display text-md font-semibold text-ink focus-visible:outline-none focus-visible:shadow-focus"
      >
        How we check
      </h2>
      <p className="mt-2 font-ui text-sm text-ink-2">
        Ghost risk comes from fixed rules, not a guess from a model. We look at how old the post is,
        whether the site marks it as reposted, whether the role is live on the company&rsquo;s own
        careers page, whether a required pay range is missing, talent-pool wording, and how often
        the company answers tl;da users.
      </p>
      <p className="mt-2 font-ui text-sm text-ink-2">
        You get a risk level and every reason behind it. It is a signal to weigh, not a verdict.
      </p>
      <Button variant="secondary" className="mt-3" onClick={onClose}>
        Got it
      </Button>
    </Card>
  );
}
