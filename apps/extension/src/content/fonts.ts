import inter400 from "../fonts/inter-latin-400-normal.woff2?url";
import inter600 from "../fonts/inter-latin-600-normal.woff2?url";
import grotesk600 from "../fonts/space-grotesk-latin-600-normal.woff2?url";
import mono500 from "../fonts/jetbrains-mono-latin-500-normal.woff2?url";

export const FONT_STYLE_ID = "tlda-fonts";

const FACES: ReadonlyArray<[family: string, weight: number, url: string]> = [
  ["Inter", 400, inter400],
  ["Inter", 600, inter600],
  ["Space Grotesk", 600, grotesk600],
  ["JetBrains Mono", 500, mono500],
];

function resolve(url: string): string {
  if (/^(https?:|chrome-extension:|data:)/.test(url)) return url;
  return typeof chrome !== "undefined" && chrome.runtime?.getURL
    ? chrome.runtime.getURL(url.replace(/^\//, ""))
    : url;
}

/**
 * @font-face rules are not applied from inside a shadow root in all cases, so they are declared
 * once at document level. This is the only style the extension adds outside its shadow root, and
 * it defines faces only (no selectors), so nothing on the page can be restyled by it.
 */
export function injectFonts(doc: Document): void {
  if (doc.getElementById(FONT_STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = FONT_STYLE_ID;
  style.textContent = FACES.map(
    ([family, weight, url]) =>
      `@font-face{font-family:"${family}";font-weight:${weight};font-display:swap;src:url("${resolve(url)}") format("woff2");}`,
  ).join("\n");
  (doc.head ?? doc.documentElement).appendChild(style);
}
