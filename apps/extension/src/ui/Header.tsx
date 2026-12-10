import type { ReactNode } from "react";
import { Button, IconButton } from "./Button";
import { BackIcon, GearIcon, HistoryIcon } from "./icons";
import { PlanBadge, type PlanBadgeProps } from "./PlanBadge";
import { Wordmark } from "./Wordmark";

export type HeaderProps =
  | {
      /** Wordmark left; plan badge, History and Settings right. */
      variant: "brand";
      plan: PlanBadgeProps;
      onHistory: () => void;
      onSettings: () => void;
    }
  | {
      /** Wordmark left, Cancel right (decoding screen). */
      variant: "cancel";
      onCancel: () => void;
    }
  | {
      variant: "back";
      /** Centered title, e.g. "Senior Backend Engineer · Acme" or "Tracker". */
      title: ReactNode;
      onBack: () => void;
      /** aria-label for the back button. Defaults to "Back" ("Back to job" on results). */
      backLabel?: string;
      /** Optional right-hand action (IconButton, link). A spacer keeps the title centered when absent. */
      action?: ReactNode;
    };

/** 52px bar: 44px touch row plus 4px vertical padding, white, bottom rule. */
export function Header(props: HeaderProps) {
  return (
    <header className="flex min-h-touch items-center justify-between gap-2 border-b border-rule bg-card px-4 py-1">
      {props.variant === "brand" ? (
        <>
          <Wordmark className="text-lg" />
          <div className="flex items-center gap-1">
            <PlanBadge {...props.plan} />
            <IconButton aria-label="History" onClick={props.onHistory}>
              <HistoryIcon width={20} height={20} />
            </IconButton>
            <IconButton aria-label="Settings" onClick={props.onSettings}>
              <GearIcon width={20} height={20} />
            </IconButton>
          </div>
        </>
      ) : props.variant === "cancel" ? (
        <>
          <Wordmark className="text-lg" />
          <Button
            variant="secondary"
            size="compact"
            className="border-rule"
            onClick={props.onCancel}
          >
            Cancel
          </Button>
        </>
      ) : (
        <>
          <IconButton aria-label={props.backLabel ?? "Back"} onClick={props.onBack}>
            <BackIcon width={20} height={20} />
          </IconButton>
          <h1 className="min-w-0 flex-1 truncate text-center font-ui text-sm font-semibold text-ink">
            {props.title}
          </h1>
          {props.action ?? <span aria-hidden="true" className="min-w-touch" />}
        </>
      )}
    </header>
  );
}
