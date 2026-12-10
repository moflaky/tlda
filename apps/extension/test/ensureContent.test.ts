import { describe, expect, it, vi } from "vitest";
import { createContentEnsurer, matchPatternToRegExp } from "../src/background/ensureContent";

const MATCHES = ["https://www.linkedin.com/jobs/*", "https://*.myworkdayjobs.com/*"];
const FEED = "https://www.linkedin.com/feed/";
const JOBS = "https://www.linkedin.com/jobs/search-results/?currentJobId=1";

function setup(pinged = false, injectFails = false) {
  const ping = vi.fn(async () => pinged);
  const inject = vi.fn(async () => {
    if (injectFails) throw new Error("no access");
  });
  const ensurer = createContentEnsurer({
    matches: MATCHES,
    files: ["assets/loader.js"],
    ping,
    inject,
  });
  return { ensurer, ping, inject };
}

describe("matchPatternToRegExp", () => {
  it("handles host wildcards, path wildcards and scheme", () => {
    const wd = matchPatternToRegExp("https://*.myworkdayjobs.com/*")!;
    expect(wd.test("https://acme.wd5.myworkdayjobs.com/en/x")).toBe(true);
    expect(wd.test("https://acme.myworkdayjobs.com.evil.io/x")).toBe(false);
  });
  it("matches subdomains and the bare host for *.", () => {
    const re = matchPatternToRegExp("https://*.example.com/*")!;
    expect(re.test("https://a.b.example.com/x")).toBe(true);
    expect(re.test("https://example.com/x")).toBe(true);
    expect(re.test("https://evilexample.com/x")).toBe(false);
    expect(re.test("http://a.example.com/x")).toBe(false);
  });
  it("rejects malformed patterns", () => {
    expect(matchPatternToRegExp("nonsense")).toBeNull();
  });
});

describe("content ensurer", () => {
  it("injects after client-side navigation to a supported page with no content script", async () => {
    const { ensurer, inject } = setup(false);
    expect(await ensurer.ensure(7, JOBS)).toBe(true);
    expect(inject).toHaveBeenCalledWith(7, ["assets/loader.js"]);
  });
  it("does not inject when the script already answers", async () => {
    const { ensurer, inject } = setup(true);
    expect(await ensurer.ensure(7, JOBS)).toBe(true);
    expect(inject).not.toHaveBeenCalled();
  });
  it("ignores unsupported pages and unknown URLs without pinging", async () => {
    const { ensurer, ping, inject } = setup(false);
    expect(await ensurer.ensure(7, FEED)).toBe(false);
    expect(await ensurer.ensure(7, undefined)).toBe(false);
    expect(ping).not.toHaveBeenCalled();
    expect(inject).not.toHaveBeenCalled();
  });
  it("collapses concurrent calls for one tab into a single injection", async () => {
    const { ensurer, inject } = setup(false);
    await Promise.all([ensurer.ensure(7, JOBS), ensurer.ensure(7, JOBS)]);
    expect(inject).toHaveBeenCalledTimes(1);
  });
  it("reports false instead of throwing when injection is refused", async () => {
    const { ensurer } = setup(false, true);
    expect(await ensurer.ensure(7, JOBS)).toBe(false);
  });
});
