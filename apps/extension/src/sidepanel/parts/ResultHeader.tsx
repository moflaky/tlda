import type { ReactNode, RefObject } from "react";
import { IconButton } from "../../ui";
import { BackIcon, CloseIcon } from "../../ui/icons";

/**
 * Both side slots are one touch target wide (44px) in every mode, so the title is as wide while
 * decoding as when it ends, and gets the rest of the bar (about 264px at 400px).
 */
const SLOT = "flex w-touch flex-none items-center";

export interface ResultHeaderProps {
  /** "Backend Engineer · Northwind". Truncates with an ellipsis; the full text is in `title`. */
  title: string;
  /** While the decode streams the left button cancels it; afterwards it goes back. */
  mode: "cancel" | "back";
  onLeft: () => void;
  /** Lets the screen measure whether the title is cut off (see `useTruncated`). */
  titleRef: RefObject<HTMLHeadingElement>;
  /** Right-hand action (copy). A spacer keeps the title centred when absent. */
  action?: ReactNode;
}

/** The result header: same 52px bar as `Header variant="back"`, plus Cancel and a full-name tooltip. */
export function ResultHeader({ title, mode, onLeft, titleRef, action }: ResultHeaderProps) {
  return (
    <header className="flex min-h-touch items-center justify-between gap-2 border-b border-rule bg-card px-4 py-1">
      <div className={SLOT}>
        {mode === "cancel" ? (
          <IconButton aria-label="Cancel decode" onClick={onLeft}>
            <CloseIcon width={20} height={20} />
          </IconButton>
        ) : (
          <IconButton aria-label="Back to job" onClick={onLeft}>
            <BackIcon width={20} height={20} />
          </IconButton>
        )}
      </div>
      <h1
        ref={titleRef}
        title={title}
        className="min-w-0 flex-1 truncate text-center font-ui text-sm font-semibold text-ink"
      >
        {title}
      </h1>
      <div className={`${SLOT} justify-end`}>{action}</div>
    </header>
  );
}
