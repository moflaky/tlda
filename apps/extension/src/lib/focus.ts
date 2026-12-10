/** The element that names a screen: its h1 (every screen renders exactly one). */
export function headingOf(root: ParentNode): HTMLElement | null {
  return root.querySelector<HTMLElement>("h1") ?? root.querySelector<HTMLElement>("h2");
}

/**
 * Moves focus to the screen's heading so a screen reader starts reading the new screen. The
 * heading gets tabIndex -1 (focusable by script, not in the Tab order). Does nothing when this
 * document does not have focus: the user is on the job page, and a screen change that arrived
 * from there (a pill click, a tab switch, a detected job) must not pull focus out of it.
 */
export function focusHeading(
  root: ParentNode,
  hasFocus: () => boolean = () => document.hasFocus(),
): boolean {
  const heading = headingOf(root);
  if (!heading || !hasFocus()) return false;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  return true;
}

/**
 * Remembers what had focus (the control that opened a sheet) and gives it back when the sheet
 * closes. Does nothing when that control is gone (a row that re-rendered).
 */
export function createFocusReturn(doc: Document = document) {
  let opener: HTMLElement | null = null;
  return {
    remember() {
      const a = doc.activeElement;
      opener = a instanceof HTMLElement && a !== doc.body ? a : null;
    },
    restore() {
      const target = opener;
      opener = null;
      // After the sheet has unmounted: focus is on <body> by then.
      setTimeout(() => {
        if (target?.isConnected) target.focus({ preventScroll: true });
      }, 0);
    },
  };
}
