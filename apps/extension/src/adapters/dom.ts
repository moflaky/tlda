import { JobInputSchema, type JobInput, type JobPageMeta, type JobSource } from "@tlda/shared";
import { clean } from "./clean";

const BLOCK = new Set([
  "P",
  "DIV",
  "SECTION",
  "ARTICLE",
  "UL",
  "OL",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "TABLE",
  "TR",
  "BLOCKQUOTE",
  "HEADER",
  "FOOTER",
  "MAIN",
  "ASIDE",
  "NAV",
  "FORM",
  "BR",
  "HR",
]);
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "BUTTON"]);

/** Visible-ish text with paragraph breaks and "- " bullets. jsdom has no innerText. */
export function htmlToText(root: Element): string {
  const out: string[] = [];
  const walk = (node: Node): void => {
    if (node.nodeType === 3) {
      out.push((node.textContent ?? "").replace(/\s+/g, " "));
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.tagName.toUpperCase();
    if (SKIP.has(tag) || el.getAttribute("aria-hidden") === "true" || el.hasAttribute("hidden"))
      return;
    if (tag === "LI") {
      out.push("\n- ");
      el.childNodes.forEach(walk);
      out.push("\n");
      return;
    }
    const block = BLOCK.has(tag);
    if (block) out.push("\n");
    el.childNodes.forEach(walk);
    if (block) out.push("\n");
  };
  walk(root);
  return out
    .join("")
    .split("\n")
    .map((l) => l.replace(/[ \t\xa0]+/g, " ").trim())
    .filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== ""))
    .join("\n")
    .trim();
}

export function textOf(doc: Document | Element, selectors: string): string | undefined {
  for (const sel of selectors.split("|")) {
    const el = doc.querySelector(sel.trim());
    const t = el?.textContent?.replace(/\s+/g, " ").trim();
    if (t) return t;
  }
  return undefined;
}

export function firstEl(doc: Document | Element, selectors: string): Element | null {
  for (const sel of selectors.split("|")) {
    const el = doc.querySelector(sel.trim());
    if (el) return el;
  }
  return null;
}

/** Entity-escaped HTML (common in JSON-LD descriptions) -> plain text. */
export function htmlStringToText(doc: Document, html: string): string {
  const box = doc.createElement("div");
  box.innerHTML = html;
  if (/<\/?[a-z][^>]*>/i.test(box.textContent ?? "")) box.innerHTML = box.textContent ?? "";
  return htmlToText(box);
}

const UNITS: Record<string, number> = {
  minute: 60e3,
  hour: 3600e3,
  day: 864e5,
  week: 6048e5,
  month: 2592e6,
};

/** "3 days ago", "Reposted 2 weeks ago", "yesterday", "today" -> YYYY-MM-DD relative to `now`. */
export function resolveRelativeDate(label: string, now: Date): string | undefined {
  const s = label.toLowerCase();
  let ms: number | undefined;
  const m = s.match(/(\d+)\+?\s*(minute|hour|day|week|month)s?\s+ago/);
  if (m) ms = Number(m[1]) * UNITS[m[2]!]!;
  else if (/\b(just now|today)\b/.test(s)) ms = 0;
  else if (/\byesterday\b/.test(s)) ms = UNITS.day!;
  if (ms === undefined) return undefined;
  return new Date(now.getTime() - ms).toISOString().slice(0, 10);
}

export function parseApplicantCount(label: string): number | undefined {
  const m = label.match(/(\d[\d,]*)\+?\s*(applicants?|applications?|people clicked apply)/i);
  if (!m) return undefined;
  if (/first\s+\d/i.test(label)) return undefined; // "Be among the first 25 applicants" is an upper bound, not a count
  return Number(m[1]!.replace(/,/g, ""));
}

export function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

interface Parts {
  url: string;
  source: JobSource;
  title?: string;
  company?: string;
  location?: string;
  text?: string;
  meta?: JobPageMeta;
}

/** Cleans, clamps to the shared limits, and validates against the shared schema. */
export function buildJob(p: Parts): JobInput | null {
  if (!p.title || !p.text) return null;
  const text = clean(p.text);
  if (!text) return null;
  const r = JobInputSchema.safeParse({
    url: p.url,
    source: p.source,
    title: p.title.slice(0, 200),
    company: p.company?.slice(0, 200),
    location: p.location?.slice(0, 200),
    text,
    meta: stripUndefined({ ...p.meta, applyUrl: safeHttpUrl(p.meta?.applyUrl) }),
  });
  return r.success ? r.data : null;
}

const APPLY_TEXT =
  /^\s*(easy apply|apply( now| today| for this (job|role|position)| to this (job|role|position)| on (company )?website)?)\s*$/i;

/** Generic Apply-button finder: buttons/links whose visible text or aria-label is an apply phrase. */
export function genericApplyButtons(doc: Document): HTMLElement[] {
  const found: HTMLElement[] = [];
  doc
    .querySelectorAll<HTMLElement>("button, a[href], [role='button'], input[type='submit']")
    .forEach((el) => {
      const label = (el.getAttribute("aria-label") ?? "").trim();
      const text = (el.textContent ?? (el as HTMLInputElement).value ?? "")
        .replace(/\s+/g, " ")
        .trim();
      if (APPLY_TEXT.test(text) || /^(easy )?apply\b/i.test(label)) found.push(el);
    });
  return found;
}

/** Only http(s) URLs may become applyUrl; javascript:, mailto:, data: and the rest are rejected. */
export function safeHttpUrl(raw: string | null | undefined, base?: string): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw, base);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}
