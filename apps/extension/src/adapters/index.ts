import type { JobInput } from "@tlda/shared";
import { ashby } from "./ashby";
import { greenhouse } from "./greenhouse";
import { indeed } from "./indeed";
import { jsonld } from "./jsonld";
import { lever } from "./lever";
import { linkedin } from "./linkedin";
import { readability } from "./readability";
import type { Adapter, ExtractContext } from "./types";
import { workday } from "./workday";

export type { Adapter, ExtractContext } from "./types";
export { clean } from "./clean";

/** Order matters: site adapters first, jsonld next, readability matches everything. */
export const ADAPTERS: readonly Adapter[] = [
  linkedin,
  greenhouse,
  indeed,
  lever,
  ashby,
  workday,
  jsonld,
  readability,
];

export function pickAdapter(url: string): Adapter {
  return ADAPTERS.find((a) => a.matches(url)) ?? readability;
}

/** Fills gaps in `base` from a JSON-LD JobPosting on the same page. Base values win. */
function enrich(base: JobInput, ld: JobInput): JobInput {
  return {
    ...base,
    company: base.company ?? ld.company,
    location: base.location ?? ld.location,
    text: base.text.length < 200 && ld.text.length > base.text.length ? ld.text : base.text,
    meta: {
      ...ld.meta,
      ...Object.fromEntries(Object.entries(base.meta).filter(([, v]) => v !== undefined)),
    },
  };
}

/** First matching adapter that finds a job wins; JSON-LD on the same page enriches it. */
export function extractJob(doc: Document, ctx: ExtractContext): JobInput | null {
  const url = ctx.url ?? doc.URL;
  const c = { ...ctx, url };
  const ld = jsonld.extract(doc, c);
  for (const a of ADAPTERS) {
    if (!a.matches(url)) continue;
    const job = a === jsonld ? ld : a.extract(doc, c);
    if (!job) continue;
    return ld && a !== jsonld ? enrich(job, ld) : job;
  }
  return null;
}

/** Apply / Easy Apply elements for the adapter that owns this URL. */
export function applyButtonsFor(doc: Document, url: string = doc.URL): HTMLElement[] {
  const a = pickAdapter(url);
  const own = a.applyButtons(doc);
  return own.length || a === readability ? own : readability.applyButtons(doc);
}
