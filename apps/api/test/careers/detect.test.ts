import { describe, expect, it } from "vitest";
import {
  boardUrl,
  detectAts,
  isUnsupportedAts,
  listEndpoint,
  slugGuesses,
} from "../../src/careers";

describe("detectAts", () => {
  it.each([
    ["https://boards.greenhouse.io/stripe/jobs/8332467", "greenhouse", "stripe", "8332467"],
    [
      "https://job-boards.greenhouse.io/stripe/jobs/8332467?gh_src=x",
      "greenhouse",
      "stripe",
      "8332467",
    ],
    [
      "https://boards.greenhouse.io/embed/job_app?for=stripe&token=8332467",
      "greenhouse",
      "stripe",
      "8332467",
    ],
    [
      "https://jobs.lever.co/palantir/ab7e3425-81d5-4705-a7b5-cd60c8a45cdb/apply",
      "lever",
      "palantir",
      "ab7e3425-81d5-4705-a7b5-cd60c8a45cdb",
    ],
    [
      "https://jobs.ashbyhq.com/ramp/4859cd5e-f2a9-44d7-81f7-8bfc0e62369f",
      "ashby",
      "ramp",
      "4859cd5e-f2a9-44d7-81f7-8bfc0e62369f",
    ],
  ])("%s", (url, provider, token, jobId) => {
    expect(detectAts(url)).toEqual({ board: { provider, token }, jobId });
  });

  it("board-only URLs have no job id, and round-trip through boardUrl", () => {
    const ref = detectAts("https://jobs.lever.co/palantir");
    expect(ref).toEqual({ board: { provider: "lever", token: "palantir" }, jobId: null });
    expect(detectAts(boardUrl(ref!.board))).toEqual(ref);
  });

  it("rejects other sites and junk", () => {
    expect(detectAts("https://www.linkedin.com/jobs/view/1")).toBeNull();
    expect(detectAts("https://acme.wd5.myworkdayjobs.com/en-US/careers/job/1")).toBeNull();
    expect(detectAts("not a url")).toBeNull();
    expect(detectAts("https://boards.greenhouse.io/")).toBeNull();
  });

  it("rejects spoofed hosts", () => {
    expect(detectAts("https://evil.com/boards.greenhouse.io/x/jobs/123")).toBeNull();
    expect(detectAts("https://boards.greenhouse.io.evil.com/x/jobs/123")).toBeNull();
    expect(detectAts("https://jobs.lever.co.evil.com/x/abcd1234")).toBeNull();
    expect(detectAts("https://evil.com/?u=https://jobs.ashbyhq.com/x")).toBeNull();
  });

  it("flags Workday as unsupported", () => {
    expect(isUnsupportedAts("https://acme.wd5.myworkdayjobs.com/x", "jsonld")).toBe(true);
    expect(isUnsupportedAts("https://example.com/x", "workday")).toBe(true);
    expect(isUnsupportedAts("https://example.com/x", "jsonld")).toBe(false);
  });
});

describe("endpoints and slugs", () => {
  it("uses the official public list endpoints", () => {
    expect(listEndpoint({ provider: "greenhouse", token: "stripe" })).toBe(
      "https://boards-api.greenhouse.io/v1/boards/stripe/jobs",
    );
    expect(listEndpoint({ provider: "lever", token: "palantir" })).toBe(
      "https://api.lever.co/v0/postings/palantir?mode=json",
    );
    expect(listEndpoint({ provider: "ashby", token: "ramp" })).toBe(
      "https://api.ashbyhq.com/posting-api/job-board/ramp",
    );
  });

  it("ATS_BASE_URL_OVERRIDE prefixes each provider on the mock", () => {
    expect(listEndpoint({ provider: "lever", token: "x" }, "http://localhost:9999/")).toBe(
      "http://localhost:9999/lever/v0/postings/x?mode=json",
    );
  });

  it("encodes hostile tokens into a single path segment", () => {
    const url = listEndpoint({ provider: "greenhouse", token: "a/../b?x=1#frag" });
    expect(url).toBe("https://boards-api.greenhouse.io/v1/boards/a%2F..%2Fb%3Fx%3D1%23frag/jobs");
    expect(new URL(url).pathname.split("/")).toHaveLength(5);
  });

  it("guesses joined and hyphenated slugs, at most two", () => {
    expect(slugGuesses("acme logistics")).toEqual(["acmelogistics", "acme-logistics"]);
    expect(slugGuesses("acme logistics group")).toHaveLength(2);
    expect(slugGuesses("ramp")).toEqual(["ramp"]);
  });
});
