import type { JobInput } from "@tlda/shared";
import { buildJob, firstEl, genericApplyButtons, htmlToText, textOf } from "./dom";
import { attempt, hostOf, ldTitleCompany, norm, pathOf } from "./probe";
import type { Adapter, ExtractContext } from "./types";

/*
 * jobs.lever.co/<company>/<posting-uuid>. Lever's markup is server-rendered and uses data-qa
 * hooks (posting-name, job-description) alongside stable semantic classes (.posting-headline,
 * .posting-categories). The company comes from the "Company - Title" document title, the logo
 * alt text or JSON-LD; otherwise undefined (never the URL slug).
 */
const TITLE = ".posting-headline h2|[data-qa='posting-name']|.posting-header h2|h2|h1";
const LOCATION =
  "[data-qa='posting-location']|.posting-categories .location|.posting-categories .sort-by-location|.location";
const APPLY_SEL =
  "a.postings-btn[href*='/apply'], a[data-qa='show-page-apply'], a[data-qa='btn-apply-bottom'], .postings-btn-wrapper a[href*='/apply'], a.template-btn-submit[href*='/apply']";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function segments(url: string): string[] {
  return pathOf(url).split("/").filter(Boolean);
}

/** "Company - Job title" (title may itself contain " - "). */
function fromDocTitle(doc: Document): { company?: string; title?: string } {
  const t = norm(doc.title);
  const i = t.indexOf(" - ");
  return i > 0 ? { company: t.slice(0, i), title: t.slice(i + 3) } : {};
}

function description(doc: Document): string | undefined {
  const sections = [
    ...doc.querySelectorAll<Element>(
      "[data-qa='job-description'], [data-qa='posting-requirements'], [data-qa='closing-description'], .section-wrapper .section.page-centered, .content .section[data-qa]",
    ),
  ];
  const roots = sections.filter((s) => !sections.some((o) => o !== s && o.contains(s)));
  if (roots.length) return roots.map((r) => htmlToText(r)).join("\n\n");
  const content = firstEl(doc, ".content|.posting-page .content|main");
  return content ? htmlToText(content) : undefined;
}

export const lever: Adapter = {
  name: "lever",
  matches: (url) => hostOf(url) === "jobs.lever.co" && segments(url).length >= 2,
  extract(doc: Document, ctx: ExtractContext): JobInput | null {
    const url = ctx.url ?? doc.URL;
    const dt = attempt(() => fromDocTitle(doc)) ?? {};
    const ld = ldTitleCompany(doc);
    const logoAlt = attempt(() =>
      norm(
        doc
          .querySelector<HTMLImageElement>(
            ".main-header-logo img, .posting-header img, img[alt$='logo' i]",
          )
          ?.alt?.replace(/\s*logo$/i, ""),
      ),
    );
    // Live categories read "London, United Kingdom / Administrative / Full-time / On-site".
    const cats = (textOf(doc, ".posting-categories") ?? "").split("/").map((s) => s.trim());
    const loc = textOf(doc, LOCATION) ?? (cats[0] || undefined);
    const workplace =
      textOf(doc, ".workplaceTypes|[data-qa='workplaceTypes']") ??
      cats.find((c) => /^(on-?site|remote|hybrid)$/i.test(c));
    return buildJob({
      url,
      source: "lever",
      title: textOf(doc, TITLE) ?? dt.title ?? ld.title,
      company: logoAlt || dt.company || ld.company || undefined,
      location: [loc, workplace].filter(Boolean).join(" · ") || undefined,
      text: attempt(() => description(doc)),
      // Lever shows no posted date or applicant count; JSON-LD enrichment supplies dates when present.
      meta: { easyApply: false },
    });
  },
  applyButtons(doc: Document): HTMLElement[] {
    const direct = [...doc.querySelectorAll<HTMLElement>(APPLY_SEL)];
    if (direct.length) return direct;
    // The /apply page itself has no Apply button; its submit is the real start of an application.
    const url = doc.URL;
    if (UUID.test(segments(url)[1] ?? "") && segments(url)[2] === "apply") {
      return [
        ...doc.querySelectorAll<HTMLElement>("button[type='submit'], [data-qa='btn-submit']"),
      ];
    }
    return genericApplyButtons(doc);
  },
};
