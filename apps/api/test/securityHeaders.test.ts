import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createApp } from "../src/index";
import { SECURITY_HEADERS, withSecurityHeaders } from "../src/lib/securityHeaders";
import { createTestDb, testEnv } from "./helpers/db";

const HEADERS_FILE = readFileSync(new URL("../../site/public/_headers", import.meta.url), "utf8");

/** Parse the `/*` block of a Cloudflare `_headers` file into lower-cased name -> value. */
function parseHeadersFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  let inBlock = false;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("#") || line.trim() === "") continue;
    if (!/^\s/.test(line)) {
      inBlock = line.trim() === "/*";
      continue;
    }
    if (!inBlock) continue;
    const i = line.indexOf(":");
    out[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return out;
}

describe("security headers", () => {
  it("_headers sets exactly the Worker's headers", () => {
    expect(parseHeadersFile(HEADERS_FILE)).toEqual(SECURITY_HEADERS);
  });

  it("CSP allows only same-origin and forbids framing", () => {
    const csp = SECURITY_HEADERS["content-security-policy"]!;
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("copies a response whose headers are immutable", async () => {
    const fetched = Response.redirect("https://tlda.app/", 302); // immutable headers
    const res = withSecurityHeaders(fetched);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://tlda.app/");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("are set on API responses, 404s and errors", async () => {
    const { db, dispose } = createTestDb();
    try {
      const app = createApp({ cache: null, limiter: null });
      const env = testEnv(db);
      for (const path of ["/v1/health", "/v1/nope", "/v1/companies/!!bad"]) {
        const res = await app.request(path, {}, env);
        for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
          expect(res.headers.get(k), `${path} ${k}`).toBe(v);
        }
      }
    } finally {
      dispose();
    }
  });
});
