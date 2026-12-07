import type { JobInput } from "@tlda/shared";
import { extractJob } from "../adapters";

/**
 * Passive detection (page load, SPA navigation): only a site adapter or JSON-LD counts, so the
 * pill never appears on pages that merely have a big block of text.
 */
export function detectJob(doc: Document, url: string, now: Date): JobInput | null {
  const job = extractJob(doc, { url, now });
  return job && job.source !== "readability" ? job : null;
}

/** Explicit request (Alt+Shift+D): the Readability fallback is allowed when nothing else matches. */
export function detectJobExplicit(doc: Document, url: string, now: Date): JobInput | null {
  return extractJob(doc, { url, now });
}
