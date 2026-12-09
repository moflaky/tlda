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

/*
 * Structural fallback for the 2026 jobs UI, whose class names are generated and unusable. It
 * anchors on text and attributes that are part of the page's meaning: the "About the job" heading,
 * /company/ and /jobs/view/ links, data-testid hooks and the " | LinkedIn" document title.
 */
const FOLLOWING = 4; // Node.DOCUMENT_POSITION_FOLLOWING
const PRECEDING = 2; // Node.DOCUMENT_POSITION_PRECEDING
const norm = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();
const follows = (a: Node, b: Node): boolean => !!(a.compareDocumentPosition(b) & FOLLOWING);
const precedes = (a: Node, b: Node): boolean => !!(a.compareDocumentPosition(b) & PRECEDING);

function aboutHeading(doc: Document): Element | null {
  return (
    [...doc.querySelectorAll("h2")].find((h) => norm(h.textContent) === "About the job") ?? null
  );
}

/** Closest ancestor of the "About the job" heading that also holds a company link. */
type TopCard = { card: Element; heading: Element } | null;
function topCard(doc: Document): { card: Element; heading: Element } | null {
  const heading = aboutHeading(doc);
  if (!heading) return null;
  for (let el = heading.parentElement; el; el = el.parentElement) {
    if (el.querySelector('a[href*="/company/"]')) return { card: el, heading };
  }
  return null;
}

/** Elements of the top card that come before the description heading. */
function beforeHeading<T extends Element>(card: Element, heading: Element, sel: string): T[] {
  return [...card.querySelectorAll<T>(sel)].filter((el) => follows(el, heading));
}

const STRUCT_APPLY = "a[href], button, [role='button']";
const isApplyLike = (el: Element): boolean =>
  /^(easy )?apply\b/i.test(norm(el.getAttribute("aria-label"))) ||
  /^(easy apply|apply( now)?)$/i.test(norm(el.textContent)) ||
  /\/safety\/go\//.test(el.getAttribute("href") ?? "");

function structuralApplyButtons(doc: Document): HTMLElement[] {
  const tc = topCard(doc);
  if (!tc) return [];
  return beforeHeading<HTMLElement>(tc.card, tc.heading, STRUCT_APPLY).filter(
    (el) => isApplyLike(el) && !el.closest("li, .job-card-container, [data-job-id]"),
  );
}

function currentJobId(url: string): string | undefined {
  try {
    const u = new URL(url);
    return (
      u.searchParams.get("currentJobId") ?? /\/jobs\/view\/(?:[^/]*-)?(\d+)/.exec(u.pathname)?.[1]
    );
  } catch {
    return undefined;
  }
}

function structuralTitle(doc: Document, tc: TopCard, url: string) {
  const id = currentJobId(url);
  if (tc && id) {
    const link = beforeHeading<HTMLAnchorElement>(
      tc.card,
      tc.heading,
      `a[href*="/jobs/view/${id}"]`,
    ).find((a) => norm(a.textContent));
    if (link) return norm(link.textContent);
  }
  return titleParts(doc)?.title;
}

/** "(3) Software Engineer | Acme | LinkedIn" -> { title, company }. */
function titleParts(doc: Document): { title: string; company: string } | undefined {
  const parts = norm(doc.title)
    .replace(/^\(\d+\)\s*/, "")
    .split(" | ")
    .map((p) => p.trim());
  if (parts.length < 3 || !/^LinkedIn$/i.test(parts[parts.length - 1]!)) return undefined;
  const company = parts[parts.length - 2]!;
  const title = parts.slice(0, -2).join(" | ");
  return title && company ? { title, company } : undefined;
}

function structuralCompany(tc: TopCard, doc: Document): string | undefined {
  if (tc) {
    for (const a of beforeHeading(tc.card, tc.heading, 'a[href*="/company/"]')) {
      const t = norm(a.textContent);
      if (t) return t;
    }
  }
  return titleParts(doc)?.company; // the 2026 page may have no /company/ link in the main document
}

const META_RE = /\bago\b|applicants?\b|clicked apply/i;
/** Innermost element of the top card whose text looks like "Place · Reposted 1 week ago · N people clicked apply". */
function structuralMeta(tc: TopCard): string | undefined {
  if (!tc) return undefined;
  const match = (el: Element) => {
    const t = norm(el.textContent);
    return t.includes("·") && META_RE.test(t);
  };
  const hit = beforeHeading(tc.card, tc.heading, "*").find(
    (el) => match(el) && ![...el.children].some(match),
  );
  return hit ? norm(hit.textContent) : undefined;
}

function structuralDescription(tc: TopCard, doc: Document): string | undefined {
  const heading = tc?.heading ?? aboutHeading(doc);
  if (!heading) return undefined;
  const box = [...doc.querySelectorAll('[data-testid="expandable-text-box"]')].find((b) =>
    precedes(b, heading),
  );
  if (!box) return undefined;
  const copy = box.cloneNode(true) as Element;
  copy.querySelectorAll('[data-testid="expandable-text-button"]').forEach((b) => b.remove());
  return (
    htmlToText(copy)
      .replace(/\s*(…|\.\.\.)\s*(more)?\s*$/i, "")
      .trim() || undefined
  );
}

function applyButtons(doc: Document): HTMLElement[] {
  // Scope to the detail pane so the list's "Easy Apply" badges are not picked up.
  const scope =
    firstEl(doc, ".jobs-search__job-details--container|.job-view-layout|.jobs-details|main") ??
    doc.body;
  const legacy = [...scope.querySelectorAll<HTMLElement>(APPLY_SEL)].filter(
    (el) => !el.closest("li.jobs-search-results__list-item, .job-card-container"),
  );
  if (legacy.length) return legacy;
  try {
    return structuralApplyButtons(doc);
  } catch {
    return [];
  }
}

function attempt<T>(fn: () => T): T | undefined {
  try {
    return fn() ?? undefined;
  } catch {
    return undefined;
  }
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
    // Each structural lookup is independent and can never throw.
    const tc = attempt(() => topCard(doc)) ?? null;
    const primaryText = norm(primary?.textContent ?? attempt(() => structuralMeta(tc)) ?? "");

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
      title: textOf(doc, TITLE) ?? attempt(() => structuralTitle(doc, tc, url)),
      company: textOf(doc, COMPANY) ?? attempt(() => structuralCompany(tc, doc)),
      location:
        location ??
        textOf(doc, ".topcard__flavor--bullet|.job-details-jobs-unified-top-card__bullet"),
      text: descEl ? htmlToText(descEl) : attempt(() => structuralDescription(tc, doc)),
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
