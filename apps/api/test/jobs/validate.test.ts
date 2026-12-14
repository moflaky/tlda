import { describe, expect, it } from "vitest";
import { jobHash } from "../../src/jobs";
import { BLOG_ARTICLE, REAL_POST } from "./fixtures";

describe("jobHash", () => {
  it("is sha256 hex and stable across formatting", async () => {
    const a = await jobHash(REAL_POST);
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(await jobHash(`  ${REAL_POST.toUpperCase().replace(/\n/g, "\n\n")}`)).toBe(a);
  });
  it("differs for different text", async () => {
    expect(await jobHash(REAL_POST)).not.toBe(await jobHash(BLOG_ARTICLE));
  });
});
