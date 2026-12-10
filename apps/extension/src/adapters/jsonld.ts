import type { JobInput } from "@tlda/shared";
import { buildJob, genericApplyButtons, htmlStringToText } from "./dom";
import type { Adapter, ExtractContext } from "./types";

type Json = Record<string, unknown>;

function isJobPosting(n: unknown): n is Json {
  if (!n || typeof n !== "object") return false;
  const t = (n as Json)["@type"];
  return Array.isArray(t) ? t.includes("JobPosting") : t === "JobPosting";
}

function collect(node: unknown, out: Json[]): void {
  if (Array.isArray(node)) node.forEach((n) => collect(n, out));
  else if (node && typeof node === "object") {
    if (isJobPosting(node)) out.push(node as Json);
    const graph = (node as Json)["@graph"];
    if (graph) collect(graph, out);
  }
}

export function findJobPosting(doc: Document): Json | null {
  const found: Json[] = [];
  doc.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
    try {
      collect(JSON.parse(s.textContent ?? ""), found);
    } catch {
      /* malformed JSON-LD is common; skip it */
    }
  });
  return found[0] ?? null;
}

const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : undefined;

function locationOf(p: Json): string | undefined {
  const remote = p.jobLocationType === "TELECOMMUTE";
  const locs = ([] as unknown[]).concat(p.jobLocation ?? []);
  const first = locs[0] as Json | undefined;
  const addr = (first?.address ?? first) as Json | undefined;
  const country = addr?.addressCountry;
  const parts = [
    str(addr?.addressLocality),
    str(addr?.addressRegion),
    str(typeof country === "object" ? (country as Json)?.name : country),
  ].filter(Boolean);
  const place = parts.join(", ");
  if (remote) return place ? `Remote (${place})` : "Remote";
  return place || undefined;
}

export const jsonld: Adapter = {
  name: "jsonld",
  matches: () => true, // any page may carry a JobPosting; extract() returns null if none
  extract(doc: Document, ctx: ExtractContext): JobInput | null {
    const p = findJobPosting(doc);
    if (!p) return null;
    const org = p.hiringOrganization as Json | string | undefined;
    return buildJob({
      url: ctx.url ?? doc.URL,
      source: "jsonld",
      title: str(p.title),
      company: typeof org === "string" ? org : str(org?.name),
      location: locationOf(p),
      text: typeof p.description === "string" ? htmlStringToText(doc, p.description) : undefined,
      meta: { postedAt: str(p.datePosted), validThrough: str(p.validThrough) },
    });
  },
  applyButtons: genericApplyButtons,
};
