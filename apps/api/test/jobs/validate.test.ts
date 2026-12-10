import { describe, expect, it } from "vitest";
import { LIMITS, type JobInput } from "@tlda/shared";
import { checkJob, checkResume, jobHash, looksLikeJob, resumeHash } from "../../src/jobs";
import { BLOG_ARTICLE, JSON_LD_POST, REAL_POST } from "./fixtures";

const job = (text: string) => ({ text }) as Pick<JobInput, "text">;

describe("looksLikeJob / checkJob", () => {
  it("accepts a real-looking post", () => {
    expect(REAL_POST.length).toBeGreaterThanOrEqual(LIMITS.jobTextMinChars);
    expect(looksLikeJob(job(REAL_POST))).toBe(true);
    expect(checkJob(job(REAL_POST))).toBeNull();
  });

  it("accepts JSON-LD JobPosting without section words", () => {
    expect(looksLikeJob(job(JSON_LD_POST))).toBe(true);
    expect(checkJob(job(JSON_LD_POST))).toBeNull();
  });

  it("rejects a blog article as not_a_job (422)", () => {
    expect(BLOG_ARTICLE.length).toBeGreaterThanOrEqual(LIMITS.jobTextMinChars);
    const err = checkJob(job(BLOG_ARTICLE));
    expect(err?.code).toBe("not_a_job");
    expect(err?.status).toBe(422);
  });

  it("needs two distinct section words, not one", () => {
    const one = `We would love you to apply. ${"Lorem ipsum dolor sit amet. ".repeat(30)}`;
    expect(looksLikeJob(job(one))).toBe(false);
  });

  it("rejects text under the minimum as not_a_job", () => {
    expect(checkJob(job("Responsibilities and requirements: apply."))?.code).toBe("not_a_job");
  });

  it("rejects 13k chars as job_too_long (413)", () => {
    const err = checkJob(job(REAL_POST.repeat(10).slice(0, 13_000)));
    expect(err?.code).toBe("job_too_long");
    expect(err?.status).toBe(413);
  });

  it("allows exactly the maximum", () => {
    expect(checkJob(job(REAL_POST.repeat(10).slice(0, LIMITS.jobTextMaxChars)))).toBeNull();
  });
});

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

describe("checkResume", () => {
  const text = "Jane Doe\nSenior engineer, 8 years of TypeScript and Postgres.";

  it("accepts a matching hash", async () => {
    expect(await checkResume({ text, hash: await resumeHash(text) })).toBeNull();
  });

  it("rejects a mismatched hash", async () => {
    const err = await checkResume({ text, hash: await resumeHash("someone else") });
    expect(err?.code).toBe("invalid_request");
    expect(err?.status).toBe(400);
  });

  it("rejects an over-long resume", async () => {
    const long = "a ".repeat(LIMITS.resumeMaxChars);
    const err = await checkResume({ text: long, hash: await resumeHash(long) });
    expect(err?.status).toBe(413);
  });
});
