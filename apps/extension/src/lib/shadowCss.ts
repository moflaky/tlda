/**
 * Makes a stylesheet written for the page work inside a Shadow root: `:root` becomes `:host`
 * (custom properties on :root do not reach into a shadow tree), and the dark-mode media block's
 * `:root:not([data-theme="light"])` collapses to plain `:host` (a shadow host has no data-theme, and
 * `:host:not(...)` is not reliably matched). `@import` is dropped: fonts are declared at
 * document level (src/content/fonts.ts).
 */
export function forShadow(css: string): string {
  return (
    css
      .replace(/@import[^;]*;/g, "")
      // The build's minifier may drop the quotes: [data-theme=light].
      .replace(/:root:not\(\[data-theme=["']?light["']?\]\)/g, ":root")
      .replace(/:root/g, ":host")
  );
}
