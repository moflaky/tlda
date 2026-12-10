import { Button } from "../../ui";
import { useActions, useApp } from "../useApp";

/**
 * "Deleted. Undo" after a tracker delete. Sits at the bottom of the panel, in the same readable
 * column as the content, and does not take space from the screen behind it. It has no live region
 * of its own: the panel's one polite region (Announcer) says "Deleted {title}. Undo is available."
 * The focus ring is the card colour, because the button sits on the ink toast (the blue ring has
 * under 3:1 against ink in dark).
 */
export function UndoToast() {
  const app = useActions();
  const pending = useApp((s) => s.pendingDelete);
  return pending ? (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center px-4 pb-4">
      <div
        className="pointer-events-auto flex w-full max-w-panel items-center gap-2 rounded-card bg-ink py-1 pl-4 pr-1 font-ui text-sm text-card"
      >
        <span className="min-w-0 flex-1 truncate">{`Deleted ${pending.item.title}`}</span>
        <Button
          variant="inverse"
          size="compact"
          className="flex-none focus-visible:shadow-[0_0_0_3px_var(--tl-card)]"
          onClick={() => app.undoDelete()}
        >
          Undo
        </Button>
      </div>
    </div>
  ) : null;
}
