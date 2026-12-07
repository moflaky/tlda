import type { JobInput } from "@tlda/shared";
import {
  safeHttpUrl,
  buildJob,
  firstEl,
  htmlToText,
  parseApplicantCount,
  resolveRelativeDate,
  textOf,
} from "./dom";
import type { Adapter, ExtractContext } from "./types";

/*
 * Selectors written against LinkedIn's "unified top card" job view, used by both /jobs/view/<id>
 * and the right pane of /jobs/search and /jobs/collections. Class names are LinkedIn's and change
 * often; every field has a fallback (the logged-out "top-card-layout" markup) and a miss yields
 * undefined, never a throw.
 */
const TITLE =
  ".job-details-jobs-unified-top-card__job-title h1|.job-details-jobs-unified-top-card__job-title|.jobs-unified-top-card__job-title|h1.top-card-layout__title|h1.t-24|h1";
const COMPANY =
  ".job-details-jobs-unified-top-card__company-name a|.job-details-jobs-unified-top-card__company-name|.jobs-unified-top-card__company-name|a.topcard__org-name-link|.topcard__flavor:first-child";
const DESCRIPTION =
  "#job-details|.jobs-description__content .jobs-box__html-content|.jobs-description-content__text|.jobs-description__content|.show-more-less-html__markup|.description__text";
const PRIMARY =
  ".job-details-jobs-unified-top-card__primary-description-container|.job-details-jobs-unified-top-card__tertiary-description-container|.jobs-unified-top-card__primary-description|.top-card-layout__first-subline";
const APPLY_SEL =
  ".jobs-apply-button, button[aria-label*='Easy Apply' i], button[aria-label^='Apply' i], a.apply-button, a[href*='/jobs/view/externalApply/'], a[data-tracking-control-name*='apply' i]";

const isEasyApplyEl = (el: Element): boolean =>
  /easy apply/i.test(`${el.getAttribute("aria-label") ?? ""} ${el.textContent ?? ""}`);

function applyButtons(doc: Document): HTMLElement[] {
  // Scope to the detail pane so the list's "Easy Apply" badges are not picked up.
  const scope =
    firstEl(doc, ".jobs-search__job-details--container|.job-view-layout|.jobs-details|main") ??
    doc.body;
  return [...scope.querySelectorAll<HTMLElement>(APPLY_SEL)].filter(
    (el) => !el.closest("li.jobs-search-results__list-item, .job-card-container"),
  );
}

/** LinkedIn external apply links wrap the destination: .../externalApply/123?url=<encoded>. */
function externalUrl(href: string): string | undefined {
  const direct = safeHttpUrl(href, "https://www.linkedin.com");
  if (!direct) return undefined;
  const u = new URL(direct);
  if (!/(^|\.)linkedin\.com$/.test(u.hostname)) return direct;
  return safeHttpUrl(u.searchParams.get("url"));
}

export const linkedin: Adapter = {
  name: "linkedin",
  matches: (url) => {
    try {
      const u = new URL(url);
      return /(^|\.)linkedin\.com$/.test(u.hostname) && u.pathname.startsWith("/jobs");
    } catch {
      return false;
    }
  },
  extract(doc: Document, ctx: ExtractContext): JobInput | null {
    const url = ctx.url ?? doc.URL;
    const descEl = firstEl(doc, DESCRIPTION);
    const primary = firstEl(doc, PRIMARY);
    const primaryText = (primary?.textContent ?? "").replace(/\s+/g, " ");

    // "Location · Reposted 2 weeks ago · Over 100 applicants" (separators are middots)
    const segments = primaryText
      .split(/[·•|]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const location =
      segments[0] && !/ago|applicant|clicked/i.test(segments[0]) ? segments[0] : undefined;
    const ageSeg = segments.find((s) => /\bago\b|today|yesterday/i.test(s));
    const countSeg = segments.find((s) => /applicant|clicked apply|applications/i.test(s));

    const buttons = applyButtons(doc);
    const easy = buttons.some(isEasyApplyEl);
    let applyUrl: string | undefined;
    for (const b of buttons) {
      const href = b.getAttribute("href") ?? b.closest("a")?.getAttribute("href");
      if (href && !isEasyApplyEl(b)) applyUrl = externalUrl(href);
      if (applyUrl) break;
    }

    return buildJob({
      url,
      source: "linkedin",
      title: textOf(doc, TITLE),
      company: textOf(doc, COMPANY),
      location:
        location ??
        textOf(doc, ".topcard__flavor--bullet|.job-details-jobs-unified-top-card__bullet"),
      text: descEl ? htmlToText(descEl) : undefined,
      meta: {
        postedAt: ageSeg ? resolveRelativeDate(ageSeg, ctx.now) : undefined,
        repostedLabel: ageSeg ? /reposted/i.test(ageSeg) || undefined : undefined,
        applicantCount: countSeg ? parseApplicantCount(countSeg) : undefined,
        applyUrl,
        easyApply: buttons.length ? easy : undefined,
      },
    });
  },
  applyButtons,
};
