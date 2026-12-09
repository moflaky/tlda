import { Button } from "../../ui";
import { useActions, useApp } from "../useApp";

/**
 * "Deleted. Undo" after a tracker delete. The aria-live region is always mounted (and polite), so
 * the text is announced when it appears. Sits at the bottom of the panel, in the same readable
 * column as the content, and does not take space from the screen behind it.
 */
export function UndoToast() {
  const app = useActions();
  const pending = useApp((s) => s.pendingDelete);
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center px-4 pb-4"
    >
      {pending ? (
        <div className="pointer-events-auto flex w-full max-w-panel items-center gap-2 rounded-card bg-ink py-1 pl-4 pr-1 font-ui text-sm text-card">
          <span className="min-w-0 flex-1 truncate">{`Deleted ${pending.item.title}`}</span>
          <Button
            variant="inverse"
            size="compact"
            className="flex-none"
            onClick={() => app.undoDelete()}
          >
            Undo
          </Button>
        </div>
      ) : null}
    </div>
  );
}
