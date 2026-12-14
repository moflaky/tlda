import { describe, expect, it } from "vitest";
import type { ZodType } from "zod";
import * as S from "../src";

const iso = "2026-12-07T12:00:00.000Z";
// [name, schema, valid, invalid]
const cases: Array<[string, ZodType, unknown, unknown]> = [
  ["AtsProvider", S.AtsProviderSchema, "ashby", "workday"],
  ["ErrorCode", S.ErrorCodeSchema, "rate_limited", "teapot"],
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

describe("limits", () => {
  it("exposes rate limits and the pay-transparency states", () => {
    expect(S.RATE_LIMITS.perMinute).toBeLessThan(S.RATE_LIMITS.perHour);
    expect(S.PAY_TRANSPARENCY_STATES).toContain("CA");
  });
});
