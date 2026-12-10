/**
 * Listens for clicks on the site's Apply / Easy Apply buttons. Capture phase and passive: it
 * observes the click and never calls preventDefault or stopPropagation, so the site's own apply
 * flow is untouched. Buttons are looked up at click time because SPAs re-render them.
 */
export function watchApply(
  doc: Document,
  getButtons: () => HTMLElement[],
  onApply: () => void,
): () => void {
  const handler = (e: Event) => {
    try {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (getButtons().some((b) => b.contains(target))) onApply();
    } catch {
      /* e.g. "Extension context invalidated": never surface errors into the page */
    }
  };
  doc.addEventListener("click", handler, { capture: true, passive: true });
  return () => doc.removeEventListener("click", handler, { capture: true });
}
