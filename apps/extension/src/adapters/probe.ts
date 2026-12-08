import { findJobPosting } from "./jsonld";

/** Small, never-throwing page probes shared by the site adapters. */

export const norm = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

/** Runs `fn`; any throw or null becomes undefined. */
export function attempt<T>(fn: () => T | null | undefined): T | undefined {
  try {
    return fn() ?? undefined;
  } catch {
    return undefined;
  }
}

export function hostOf(url: string): string | undefined {
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
}

export function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return "";
  }
}

/** Innermost element under `root` whose own text matches `re` (short text only, so containers lose). */
export function byText(root: ParentNode, re: RegExp, sel = "*", maxLen = 120): Element | undefined {
  const hits = [...root.querySelectorAll(sel)].filter((el) => {
    const t = norm(el.textContent);
    return t.length > 0 && t.length <= maxLen && re.test(t);
  });
  return hits.find((el) => ![...el.children].some((c) => hits.includes(c)));
}

/** Text of the element right after a label element ("Location" -> "Remote"), if the label exists. */
export function valueAfterLabel(root: ParentNode, label: RegExp): string | undefined {
  const l = byText(root, label, "h1, h2, h3, h4, h5, h6, dt, th, label, span, div, p", 40);
  if (!l) return undefined;
  for (let el: Element | null = l; el && el !== (root as Element); el = el.parentElement) {
    const next = el.nextElementSibling;
    const t = norm(next?.textContent);
    if (t) return t;
  }
  return undefined;
}

/** `<meta property|name=...>` content. */
export function metaContent(doc: Document, key: string): string | undefined {
  const el = doc.querySelector(`meta[property="${key}"], meta[name="${key}"]`);
  return norm(el?.getAttribute("content")) || undefined;
}

const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : undefined;

/** Title and company from an embedded JSON-LD JobPosting, used as a last-resort field fallback. */
export function ldTitleCompany(doc: Document): { title?: string; company?: string } {
  const p = attempt(() => findJobPosting(doc));
  if (!p) return {};
  const org = p.hiringOrganization as Record<string, unknown> | string | undefined;
  return {
    title: str(p.title),
    company: typeof org === "string" ? str(org) : str(org?.name),
  };
}

/** datePosted from an embedded JSON-LD JobPosting. */
export function ldDatePosted(doc: Document): string | undefined {
  return str(attempt(() => findJobPosting(doc))?.datePosted);
}

/**
 * Values of a field whose element starts with a visually hidden label ("locations" + values).
 * Prefers <dd> values, then leaf elements after the label, then the text with the label stripped.
 */
export function valuesAfterLabel(el: Element, label: RegExp): string[] {
  const dds = [...el.querySelectorAll("dd")].map((d) => norm(d.textContent)).filter(Boolean);
  if (dds.length) return dds;
  const leaves = [...el.querySelectorAll("*")]
    .filter((e) => e.children.length === 0)
    .map((e) => norm(e.textContent))
    .filter(Boolean);
  if (leaves.length > 1 && label.test(leaves[0]!)) return leaves.slice(1);
  if (leaves.length > 1) return leaves;
  const t = norm(el.textContent).replace(new RegExp(label.source, "i"), "").trim();
  return t ? [t] : [];
}
