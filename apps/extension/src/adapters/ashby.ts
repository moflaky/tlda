import type { JobInput } from "@tlda/shared";
import { buildJob, firstEl, genericApplyButtons, htmlToText, textOf } from "./dom";
import { attempt, hostOf, ldTitleCompany, norm, pathOf, valueAfterLabel } from "./probe";
import type { Adapter, ExtractContext } from "./types";

/*
 * jobs.ashbyhq.com/<org>/<posting-uuid>[/application]. Ashby is a React app with generated
 * (CSS-module) class names, so nothing here selects on a full class. Hooks: the page's single h1,
 * the #overview tab panel and ARIA tab roles, partial-class [class*='_descriptionText'] as a
 * bonus only, "Location" style labels read by text, the "Title @ Org" document title, JSON-LD.
 */
const DESCRIPTION =
  ".ashby-job-posting-description|" +
  "#overview [class*='_descriptionText']|[class*='_descriptionText']|#overview|[role='tabpanel']#overview|[role='tabpanel']";
const APPLY_SEL = "a[href$='/application'], a[href*='/application?']";

function segments(url: string): string[] {
  return pathOf(url).split("/").filter(Boolean);
}

/** "Job title @ Org" */
function fromDocTitle(doc: Document): { title?: string; company?: string } {
  const t = norm(doc.title);
  const i = t.lastIndexOf(" @ ");
  return i > 0 ? { title: t.slice(0, i), company: t.slice(i + 3) } : {};
}

export const ashby: Adapter = {
  name: "ashby",
  matches: (url) => hostOf(url) === "jobs.ashbyhq.com" && segments(url).length >= 2,
  extract(doc: Document, ctx: ExtractContext): JobInput | null {
    const url = ctx.url ?? doc.URL;
    const dt = attempt(() => fromDocTitle(doc)) ?? {};
    const ld = ldTitleCompany(doc);
    const descEl = attempt(() => firstEl(doc, DESCRIPTION));
    const logoAlt = attempt(() =>
      norm(
        doc
          .querySelector<HTMLImageElement>("header img[alt], nav img[alt]")
          ?.alt?.replace(/\s*logo$/i, ""),
      ),
    );
    return buildJob({
      url,
      source: "ashby",
      title: textOf(doc, "h1") ?? dt.title ?? ld.title,
      company: dt.company ?? ld.company ?? (logoAlt || undefined),
      location: attempt(() => valueAfterLabel(doc, /^location$/i)),
      text: descEl ? htmlToText(descEl) : undefined,
      meta: { easyApply: false },
    });
  },
  applyButtons(doc: Document): HTMLElement[] {
    const direct = [...doc.querySelectorAll<HTMLElement>(APPLY_SEL)].filter((el) =>
      /apply/i.test(norm(el.textContent) || el.getAttribute("aria-label") || ""),
    );
    return direct.length ? direct : genericApplyButtons(doc);
  },
};
