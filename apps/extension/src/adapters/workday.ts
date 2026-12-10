import type { JobInput } from "@tlda/shared";
import { buildJob, firstEl, genericApplyButtons, htmlToText, resolveRelativeDate } from "./dom";
import {
  attempt,
  hostOf,
  ldDatePosted,
  ldTitleCompany,
  metaContent,
  norm,
  pathOf,
  valuesAfterLabel,
} from "./probe";
import type { Adapter, ExtractContext } from "./types";

/*
 * <tenant>.wd<N>.myworkdayjobs.com/[locale/]<site>/job/<place>/<title>_<reqid>. Workday's
 * generated class names are useless, but it exposes a deliberate automation contract:
 * data-automation-id. The description renders late; extract() returns null until
 * jobPostingDescription exists, and the content controller keeps re-reading while nothing is
 * detected (see src/content/waitFor.ts for the one-shot hotkey path).
 */
export const DESCRIPTION_SEL = "[data-automation-id='jobPostingDescription']";

const aid = (id: string) => `[data-automation-id='${id}']`;
const TITLE = `${aid("jobPostingHeader")}|h2${aid("jobPostingHeader")}|h1`;
const APPLY_SEL = `${aid("adventureButton")}, ${aid("applyButton")}, ${aid("jobPostingApplyButton")}`;

const text = (doc: Document, sel: string) =>
  sel
    .split("|")
    .map((s) => norm(doc.querySelector(s)?.textContent))
    .find(Boolean);

export const workday: Adapter = {
  name: "workday",
  matches: (url) => {
    const h = hostOf(url);
    return !!h && h.endsWith(".myworkdayjobs.com") && /\/job\//.test(pathOf(url));
  },
  extract(doc: Document, ctx: ExtractContext): JobInput | null {
    const url = ctx.url ?? doc.URL;
    const descEl = firstEl(doc, DESCRIPTION_SEL);
    const ld = ldTitleCompany(doc);
    const postedEl = attempt(() => firstEl(doc, aid("postedOn")));
    const posted = postedEl
      ? attempt(() => valuesAfterLabel(postedEl, /^posted on:?/i).join(" "))
      : undefined;
    const locEl = attempt(() => firstEl(doc, `${aid("locations")}|${aid("location")}`));
    const location = locEl
      ? attempt(() => valuesAfterLabel(locEl, /^locations?:?/i).join("; "))
      : undefined;
    const buttons = attempt(() => applyButtons(doc)) ?? [];
    return buildJob({
      url,
      source: "workday",
      title:
        attempt(() => text(doc, TITLE)) ??
        metaContent(doc, "og:title") ??
        ld.title ??
        (norm(doc.title) || undefined),
      // JSON-LD names can carry a legal-entity code prefix ("2100 NVIDIA USA").
      company:
        (ld.company ?? metaContent(doc, "og:site_name"))?.replace(/^\d+\s+/, "") || undefined,
      location,
      text: descEl ? htmlToText(descEl) : undefined,
      meta: {
        // "posted 3 days ago", "posted today", "posted 30+ days ago"
        postedAt: ldDatePosted(doc) ?? (posted ? resolveRelativeDate(posted, ctx.now) : undefined),
        easyApply: buttons.length ? false : undefined,
      },
    });
  },
  applyButtons,
};

function applyButtons(doc: Document): HTMLElement[] {
  const direct = [...doc.querySelectorAll<HTMLElement>(APPLY_SEL)];
  return direct.length ? direct : genericApplyButtons(doc);
}
