import { LIMITS, resumeHash, type JobInput, type ResumeInput } from "@tlda/shared";
import { HttpError } from "../lib/errors";
import { sha256Hex } from "../lib/hash";
import { normalizeJobText } from "./normalize";

const JOB_WORDS = ["responsibilities", "requirements", "qualifications", "experience", "apply"];
const JOB_WORD_RES = JOB_WORDS.map((w) => new RegExp(String.raw`\b${w}\b`, "i"));
const JSON_LD_JOB = /"@type"\s*:\s*"JobPosting"/i;

/** SPEC §6 layer 2: JSON-LD JobPosting, or at least two job-post section words. */
export function looksLikeJob(job: Pick<JobInput, "text">): boolean {
  if (JSON_LD_JOB.test(job.text)) return true;
  return JOB_WORD_RES.filter((re) => re.test(job.text)).length >= 2;
}

/** sha256 of the normalized job text (SPEC §4.1 step 2). */
export function jobHash(text: string): Promise<string> {
  return sha256Hex(normalizeJobText(text));
}

/** Length + shape checks. Returns the error to throw/serialize, or null when the job is acceptable. */
export function checkJob(job: Pick<JobInput, "text">): HttpError | null {
  const len = job.text.length;
  if (len > LIMITS.jobTextMaxChars) {
    return new HttpError(
      "job_too_long",
      `Job text is over ${LIMITS.jobTextMaxChars} characters.`,
      413,
    );
  }
  if (len < LIMITS.jobTextMinChars || !looksLikeJob(job)) {
    return new HttpError("not_a_job", "This page doesn't look like a job post.", 422);
  }
  return null;
}

/** The resume hash comes from @tlda/shared so client and server agree. */
export { resumeHash };

/** Recomputes resume.hash server-side; null when valid, otherwise a 4xx `invalid_request`. */
export async function checkResume(resume: ResumeInput): Promise<HttpError | null> {
  if (resume.text.length > LIMITS.resumeMaxChars) {
    return new HttpError(
      "invalid_request",
      `Resume is over ${LIMITS.resumeMaxChars} characters.`,
      413,
    );
  }
  if ((await resumeHash(resume.text)) !== resume.hash) {
    return new HttpError("invalid_request", "Resume hash does not match the resume text.", 400);
  }
  return null;
}
