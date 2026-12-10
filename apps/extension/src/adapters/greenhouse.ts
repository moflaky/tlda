import type { JobInput } from "@tlda/shared";
import { buildJob, firstEl, genericApplyButtons, htmlToText, textOf } from "./dom";
import type { Adapter, ExtractContext } from "./types";

/*
 * Two layouts: new job-boards.greenhouse.io (.job__title / .job__description) and the classic
 * boards.greenhouse.io (#header / #content, h1.app-title). Company falls back to the
 * "Job Application for X at Y" <title>.
 */
export const greenhouse: Adapter = {
  name: "greenhouse",
  matches: (url) => {
    try {
      const h = new URL(url).hostname;
      return (
        h === "boards.greenhouse.io" ||
        h === "job-boards.greenhouse.io" ||
        h.endsWith(".greenhouse.io")
      );
    } catch {
      return false;
    }
  },
  extract(doc: Document, ctx: ExtractContext): JobInput | null {
    const url = ctx.url ?? doc.URL;
    const descEl = firstEl(doc, ".job__description|#content .body|#content|.job-post-content");
    const titleTag = doc.title.match(/^Job Application for (.+?) at (.+)$/i);
    const company =
      textOf(doc, ".company-name")?.replace(/^at\s+/i, "") ??
      doc
        .querySelector<HTMLImageElement>(".logo img, .job__header img")
        ?.alt?.replace(/\s*logo$/i, "")
        .trim() ??
      titleTag?.[2]?.trim();
    return buildJob({
      url,
      source: "greenhouse",
      title:
        textOf(doc, ".job__title h1|h1.job__title|h1.app-title|.job__title|h1") ??
        titleTag?.[1]?.trim(),
      company: company || undefined,
      location: textOf(doc, ".job__location|.location"),
      text: descEl ? htmlToText(descEl) : undefined,
      // Greenhouse pages show no posted date or applicant count; JSON-LD enrichment fills dates when present.
      meta: { easyApply: false },
    });
  },
  applyButtons(doc: Document): HTMLElement[] {
    const direct = [
      ...doc.querySelectorAll<HTMLElement>(
        "#apply_button, a[href='#app'], .job__header .btn, button[data-testid='apply-button'], a.btn--apply",
      ),
    ];
    return direct.length ? direct : genericApplyButtons(doc);
  },
};
