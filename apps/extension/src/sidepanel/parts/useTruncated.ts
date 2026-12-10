import { useLayoutEffect, useState, type RefObject } from "react";

/** True when the element's text is cut off with an ellipsis. Re-measured when the panel is resized. */
export function useTruncated(ref: RefObject<HTMLElement>, text: string): boolean {
  const [truncated, setTruncated] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      // Sub-pixel safe: compare the text's real width (rounded up) with the box (rounded up).
      const box = el.getBoundingClientRect().width || el.clientWidth;
      let text = el.scrollWidth;
      if (typeof document.createRange === "function") {
        const range = document.createRange();
        range.selectNodeContents(el);
        text = Math.max(text, range.getBoundingClientRect?.().width ?? 0);
      }
      setTruncated(Math.ceil(text) > Math.ceil(box));
    };
    measure();
    // Web fonts change the text width without changing the element's size.
    void document.fonts?.ready.then(measure);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, text]);
  return truncated;
}
