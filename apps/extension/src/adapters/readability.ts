import type { JobInput } from "@tlda/shared";
import { buildJob, genericApplyButtons, htmlToText } from "./dom";
import type { Adapter, ExtractContext } from "./types";

const NOISE =
  "nav, header, footer, aside, form, script, style, [role='navigation'], [role='banner'], [role='contentinfo'], [id*='cookie' i], [class*='cookie' i]";

function mainContent(doc: Document): Element | null {
  const direct = doc.querySelector("main, article, [role='main']");
  if (direct) return direct;
  let best: Element | null = null;
  let bestLen = 0;
  doc.querySelectorAll("div, section").forEach((el) => {
    const own = [...el.children]
      .filter((c) => /^(P|UL|OL|H\d)$/i.test(c.tagName))
      .reduce((n, c) => n + (c.textContent?.length ?? 0), 0);
    if (own > bestLen) {
      best = el;
      bestLen = own;
    }
  });
  return best;
}

/** Generic fallback: heuristic main-content extraction. Matches every URL, so register it last. */
export const readability: Adapter = {
  name: "readability",
  matches: () => true,
  extract(doc: Document, ctx: ExtractContext): JobInput | null {
    const main = mainContent(doc);
    if (!main) return null;
    const copy = main.cloneNode(true) as Element;
    copy.querySelectorAll(NOISE).forEach((n) => n.remove());
    const meta = (p: string) =>
      doc
        .querySelector(`meta[property='${p}'], meta[name='${p}']`)
        ?.getAttribute("content")
        ?.trim();
    const h1 =
      main.querySelector("h1")?.textContent?.trim() || doc.querySelector("h1")?.textContent?.trim();
    const title = h1 || meta("og:title") || doc.title.split(/[|–—-]/)[0]?.trim();
    const company = meta("og:site_name") ?? doc.title.split(/[|–—]/)[1]?.trim();
    return buildJob({
      url: ctx.url ?? doc.URL,
      source: "readability",
      title,
      company,
      text: htmlToText(copy),
      meta: {},
    });
  },
  applyButtons: genericApplyButtons,
};
