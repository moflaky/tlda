import type { JobInput } from "@tlda/shared";
import { buildJob, firstEl, htmlToText, resolveRelativeDate, safeHttpUrl, textOf } from "./dom";
import { attempt, byText, hostOf, ldTitleCompany, norm, pathOf } from "./probe";
import type { Adapter, ExtractContext } from "./types";

/*
 * Indeed serves the same detail markup on /viewjob?jk=... and in the right pane of /jobs?...&vjk=...
 * Hooks, most stable first: data-testid attributes, the #jobDescriptionText id, the Indeed Apply
 * button id/testid, then the "Title - Company - Place | Indeed.com" document title and JSON-LD.
 * Indeed's class names (jobsearch-*, css-1abc) are not relied on.
 */
const TITLE =
  "[data-testid='vj-job-title']|[data-testid='company-info-title-row'] h1,[data-testid='company-info-title-row'] h5|[data-testid='vj-job-title-compact']|[data-testid='jobsearch-JobInfoHeader-title']|h1[data-testid*='JobInfoHeader']|h1.jobsearch-JobInfoHeader-title|h1";
const COMPANY =
  "[data-testid='inlineHeader-companyName']|[data-testid='jobsearch-JobInfoHeader-companyNameLink']|[data-testid='company-name']|[data-company-name='true']";
const LOCATION =
  "[data-testid='inlineHeader-companyLocation']|[data-testid='jobsearch-JobInfoHeader-companyLocation']|[data-testid='job-location']";
const DESCRIPTION = "#jobDescriptionText|[data-testid='jobsearch-JobComponent-description']";
const PANE =
  "#jobsearch-ViewjobPaneWrapper|[data-testid='viewjob-main-content']|[data-testid='viewjob-job-content']|[data-testid='jobsearch-ViewjobPaneWrapper']|main";
const EASY_SEL =
  "#indeedApplyButton, button[id*='indeedApplyButton' i], [data-testid='indeedApplyButton'], [data-testid='indeed-apply-button'], button[aria-label*='Apply now' i][data-indeed-apply-joburl]";
const LIVE_APPLY_SEL = "a[data-testid='viewjob-apply'], [data-testid='primary-apply-action']";
const EXTERNAL_SEL =
  "[data-testid='apply-button-container'] a[href], a[data-testid='applyButton'], button[aria-haspopup='dialog'][aria-label*='Apply on company' i], a[aria-label*='Apply on company' i]";

const POSTED_RE = /\b(posted|active)\b.*\bago\b|\bjust posted\b|\bposted today\b|\btoday\b/i;
const EASY_RE = /\beasily apply\b|\bindeed apply\b/i;

function scope(doc: Document): ParentNode {
  return firstEl(doc, PANE) ?? doc;
}

function applyButtons(doc: Document): HTMLElement[] {
  const root = scope(doc);
  const sel = `${LIVE_APPLY_SEL}, ${EASY_SEL}, ${EXTERNAL_SEL}`;
  const all = [...root.querySelectorAll<HTMLElement>(sel)].filter(
    (el) => !el.closest("li, [data-jk], .job_seen_beacon"), // skip result-list cards
  );
  // A wrapper and the link inside it both match; keep the innermost only.
  const found = all.filter((el) => !all.some((o) => o !== el && el.contains(o)));
  if (found.length) return found;
  // Text fallback inside the detail pane: "Apply now" / "Apply on company site".
  return [...root.querySelectorAll<HTMLElement>("button, a[href]")].filter(
    (el) =>
      /^(apply now|apply on company site|apply on employer site)$/i.test(norm(el.textContent)) &&
      !el.closest("li, [data-jk], .job_seen_beacon"),
  );
}

const ON_SITE_RE = /on (the )?(company|employer) (web)?site/i;

/**
 * Live pane: [data-testid=company-info-metadata] reads "COMPANY·4.0·Address" with the rating
 * sometimes glued to the address ("4.051 Gage Boulevard"). Location is best effort.
 */
function fromMetadata(root: ParentNode): { company?: string; location?: string } {
  const el = root.querySelector("[data-testid='company-info-metadata']");
  if (!el) return {};
  const parts = (el.textContent ?? "")
    .split("·")
    .map((p) => norm(p))
    .filter(Boolean);
  const company = parts[0];
  if (parts.length < 2) return { company };
  const last = parts[parts.length - 1]!;
  const loc = last.replace(/^\d\.\d(?=\d)/, "").trim();
  return { company, location: /^\d(\.\d)?$/.test(loc) ? undefined : loc || undefined };
}

/** First sibling after the "Full job description" heading that has substantial text. */
function liveDescription(root: ParentNode): Element | undefined {
  const h = root.querySelector("[data-testid='vj-job-description-heading']");
  for (let n = h?.nextElementSibling; n; n = n.nextElementSibling) {
    if (norm(n.textContent).length >= 200) return n;
  }
  return undefined;
}

/** "Title - Company - Place | Indeed.com" (also "Title - Company | Indeed.com"). */
function fromDocTitle(doc: Document) {
  const parts = norm(doc.title)
    .replace(/\s*\|\s*Indeed(\.com)?$/i, "")
    .split(" - ")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return {};
  return { title: parts[0], company: parts[1], location: parts[2] };
}

export const indeed: Adapter = {
  name: "indeed",
  matches: (url) => {
    const h = hostOf(url);
    if (!h || !/(^|\.)indeed\.com$/.test(h)) return false;
    const p = pathOf(url);
    return /^\/(m\/)?(viewjob|jobs|job|rc\/clk|pagead)/.test(p) || /[?&]vjk=/.test(url);
  },
  extract(doc: Document, ctx: ExtractContext): JobInput | null {
    const url = ctx.url ?? doc.URL;
    const root = scope(doc);
    const descEl = attempt(() => liveDescription(root)) ?? firstEl(doc, DESCRIPTION);
    const md = attempt(() => fromMetadata(root)) ?? {};
    const dt = attempt(() => fromDocTitle(doc)) ?? {};
    const ld = ldTitleCompany(doc);
    const posted = attempt(() => byText(root, POSTED_RE, "span, div, p, li"));
    const buttons = attempt(() => applyButtons(doc)) ?? [];
    const easy = buttons.some((b) => {
      const label = `${b.getAttribute("aria-label") ?? ""} ${norm(b.textContent)}`;
      if (b.matches(LIVE_APPLY_SEL)) return !ON_SITE_RE.test(label);
      return b.matches(EASY_SEL) || EASY_RE.test(label);
    });
    let applyUrl: string | undefined;
    for (const b of buttons) {
      const href = b.getAttribute("href") ?? b.closest("a")?.getAttribute("href");
      const abs = safeHttpUrl(href, url);
      if (abs && !/(^|\.)indeed\.com$/.test(new URL(abs).hostname)) applyUrl = abs;
      if (applyUrl) break;
    }
    // Indeed's "Apply on company site" links go through its own redirector; that is not a target
    // we can name, so applyUrl is only set when the href already points off Indeed.

    return buildJob({
      url,
      source: "indeed",
      title: textOf(doc, TITLE) ?? dt.title ?? ld.title,
      company: md.company ?? textOf(doc, COMPANY) ?? dt.company ?? ld.company,
      location: md.location ?? textOf(doc, LOCATION) ?? dt.location,
      text: descEl ? htmlToText(descEl) : undefined,
      meta: {
        postedAt: posted
          ? resolveRelativeDate(norm(posted.textContent).replace(/just posted/i, "today"), ctx.now)
          : undefined,
        applyUrl,
        easyApply: buttons.length ? easy : undefined,
      },
    });
  },
  applyButtons,
};
