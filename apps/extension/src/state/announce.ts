import type { AppState } from "./store";

/** The undo toast's line, as spoken. The visible toast says "Deleted {title}" and an Undo button. */
export const undoLine = (title: string) => `Deleted ${title}. Undo is available.`;

/**
 * The polite live region's text for a store change, or null when nothing should be said.
 * Said: a decode finishing and a delete that can be undone. Not said: each SSE section as it
 * arrives, and nothing that already has its own role on screen: the error banner is role=alert
 * (that is how a failed decode's error line is read), the offline line and the session-ended
 * notice are role=status, and a screen change moves focus to the new heading. So no line is
 * read twice.
 */
export function announcementFor(prev: AppState, next: AppState): string | null {
  if (prev.decoding && !next.decoding) {
    const d = next.decode;
    if (d?.done && !d.example) {
      return d.match ? `Decode ready, fit score ${d.match.score}` : "Decode ready";
    }
  }
  const p = next.pendingDelete;
  if (p && p.item.id !== prev.pendingDelete?.item.id) return undoLine(p.item.title);
  return null;
}
