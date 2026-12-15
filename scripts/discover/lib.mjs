// Shared helpers for the discovery tool. No dependencies.
import { mkdirSync, existsSync, readFileSync, appendFileSync } from "node:fs";

export const UA = "tlda-discovery/1.0";
export const OUT = new URL("./out/", import.meta.url);
mkdirSync(OUT, { recursive: true });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** GET with backoff on 429/5xx/network errors. `gate` is awaited before every try, retries included. Returns { status, text } (4xx other than 429 returned as is). */
export async function politeGet(url, { tries = 5, timeoutMs = 30000, gate } = {}) {
  let wait = 2000;
  for (let i = 0; i < tries; i++) {
    try {
      await gate?.();
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "application/json,text/plain,*/*" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429 || res.status >= 500) {
        const ra = Number(res.headers.get("retry-after"));
        await res.arrayBuffer().catch(() => {});
        if (i === tries - 1) return { status: res.status, text: "" };
        await sleep(Math.min(60000, ra > 0 ? ra * 1000 : wait));
        wait *= 2;
        continue;
      }
      return { status: res.status, text: await res.text() };
    } catch (e) {
      if (i === tries - 1) return { status: 0, text: "", error: String(e?.message ?? e) };
      await sleep(wait);
      wait *= 2;
    }
  }
}

export function readJsonl(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}
export const appendJsonl = (file, obj) => appendFileSync(file, JSON.stringify(obj) + "\n");

const JUNK = new Set([
  "embed",
  "jobs",
  "job",
  "careers",
  "api",
  "v1",
  "boards",
  "static",
  "assets",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
  "about",
  "login",
  "signin",
  "sign-in",
  "undefined",
  "null",
  "test",
  "demo",
  "example",
  "www",
  "apply",
  "search",
  "css",
  "js",
  "images",
  "img",
  "public",
  "_next",
  "health",
  "privacy",
  "terms",
  "cdn-cgi",
]);
export const TOKEN_RE = /^[a-z0-9][a-z0-9_-]{0,60}$/;

/** URL from the CDX index -> { ats, token } or null. */
export function tokenFromUrl(raw) {
  let u;
  try {
    u = new URL(raw.startsWith("http") ? raw : "https://" + raw);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  let ats, seg;
  if (host.endsWith("greenhouse.io")) {
    ats = "greenhouse";
    seg = u.pathname.split("/")[1] ?? "";
    if (seg === "embed") seg = u.searchParams.get("for") ?? "";
  } else if (host === "jobs.lever.co") {
    ats = "lever";
    seg = u.pathname.split("/")[1] ?? "";
  } else if (host === "jobs.ashbyhq.com") {
    ats = "ashby";
    seg = u.pathname.split("/")[1] ?? "";
  } else return null;
  let token;
  try {
    token = decodeURIComponent(seg).toLowerCase().trim();
  } catch {
    return null;
  }
  if (ats === "ashby") token = token.toLowerCase();
  if (!TOKEN_RE.test(token) || JUNK.has(token) || token.length < 2) return null;
  return { ats, token };
}
