import { describe, expect, it } from "vitest";
import type { ZodType } from "zod";
import * as S from "../src";

const iso = "2026-12-07T12:00:00.000Z";
const careers = {
  status: "found_open",
  provider: "greenhouse",
  boardUrl: "https://boards.greenhouse.io/acme",
  matchedUrl: null,
  firstSeenOpenAt: null,
  closedAt: null,
  checkedAt: iso,
};
const jobInput = {
  url: "https://example.com/j/1",
  source: "greenhouse",
  title: "Eng",
  text: "body",
};

// [name, schema, valid, invalid]
const cases: Array<[string, ZodType, unknown, unknown]> = [
  ["JobSource", S.JobSourceSchema, "lever", "monster"],
  [
    "JobPageMeta",
    S.JobPageMetaSchema,
    { postedAt: iso, applyUrl: "https://x.com" },
    { applyUrl: "not a url" },
  ],
  ["JobInput", S.JobInputSchema, jobInput, { ...jobInput, text: "" }],
  ["AtsProvider", S.AtsProviderSchema, "ashby", "workday"],
  ["CareersCheck", S.CareersCheckSchema, careers, { ...careers, status: "maybe" }],
  ["ErrorCode", S.ErrorCodeSchema, "rate_limited", "quota_exceeded"],
  [
    "ApiError",
    S.ApiErrorSchema,
    { error: { code: "not_found", message: "Not found" } },
    { error: { code: "nope", message: "x" } },
  ],
];

describe.each(cases)("%s", (_name, schema, valid, invalid) => {
  it("accepts a valid value", () => {
    expect(schema.safeParse(valid).success).toBe(true);
  });
  it("rejects an invalid value", () => {
    expect(schema.safeParse(invalid).success).toBe(false);
  });
});

describe("JobInput defaults", () => {
  it("fills meta with an empty object", () => {
    expect(S.JobInputSchema.parse(jobInput).meta).toEqual({});
  });
});

describe("limits", () => {
  it("exposes rate limits and careers-check settings", () => {
    expect(S.RATE_LIMITS.perMinute).toBeLessThan(S.RATE_LIMITS.perHour);
    expect(S.CAREERS_CHECK.maxFetchesPerCronRun).toBeLessThan(50);
    expect(S.PAY_TRANSPARENCY_STATES).toContain("CA");
  });
});
