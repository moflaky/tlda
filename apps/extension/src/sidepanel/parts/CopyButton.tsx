import { useEffect, useState } from "react";
import { Button } from "../../ui";

/**
 * Copies `text`, then tells the host (which may ask "Applied?"). `label` is the accessible name;
 * the visible word is "Copy" and turns into "Copied" for two seconds.
 */
export function CopyButton({
  text,
  label,
  onCopied,
  variant = "secondary",
  className,
  children = "Copy",
}: {
  text: string;
  label: string;
  onCopied: () => void;
  variant?: "secondary" | "primary";
  className?: string;
  children?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const t = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(t);
  }, [state]);

  return (
    <Button
      variant={variant}
      size="compact"
      className={className}
      aria-label={state === "copied" ? `${label} (copied)` : label}
      onClick={() => {
        const write = navigator.clipboard?.writeText(text);
        if (!write) return setState("failed");
        write.then(
          () => {
            setState("copied");
            onCopied();
          },
          () => setState("failed"),
        );
      }}
    >
      {state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : children}
    </Button>
  );
}
