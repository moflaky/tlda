import { ApplyToast, TOAST_AUTO_DISMISS_MS, mountInShadow } from "../ui";

/** Shown when the tracker call failed after the user tapped Yes. */
function SaveFailed() {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{ width: "320px", maxWidth: "calc(100vw - 2 * var(--tl-space-6))" }}
      className="box-border flex flex-col gap-1 rounded-card bg-ink p-4 font-ui text-card shadow-pill"
    >
      <p className="m-0 font-display text-md font-semibold">Couldn&rsquo;t save that</p>
      <p className="m-0 text-sm text-rule-strong">Open tl;da and set the status there.</p>
    </div>
  );
}

export interface ToastProps {
  company: string;
  firstTime: boolean;
  onYes: () => Promise<void>;
  onDismiss: () => void;
  /** Called after the failure note replaced the toast (so the caller can schedule its removal). */
  onSaveFailed: () => void;
}

export interface MountedToast {
  unmount(): void;
  /** Starts the fade-out; the caller unmounts once it has run (see overlay.ts). */
  leave(): void;
  readonly autoDismissMs: number;
}

/**
 * The React toast. Loaded with a dynamic import so job pages only download React and the shared
 * UI chunk when a toast is actually shown.
 */
export function mountToast(root: ShadowRoot, props: ToastProps): MountedToast {
  const m = mountInShadow(
    root,
    <ApplyToast
      company={props.company}
      firstTime={props.firstTime}
      onDismiss={props.onDismiss}
      onYes={() => {
        // The toast switches to "Saved" at once; if the tracker call fails, say so instead.
        props.onYes().catch(() => {
          m.render(<SaveFailed />);
          props.onSaveFailed();
        });
      }}
    />,
  );
  // mountInShadow appends its container to the root last; it is what gets animated.
  const container = root.lastElementChild;
  return {
    unmount: () => m.unmount(),
    leave: () => container?.classList.add("tl-pop-out"),
    autoDismissMs: TOAST_AUTO_DISMISS_MS,
  };
}
