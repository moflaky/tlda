import { JOB_FACTS } from "./jobFacts";
import { z } from "zod";
import { SkillSlug } from "./skills";

/**
 * Stack-fit search index (R5): the compact shapes the nightly build writes and the browser downloads.
 * Keys are short on purpose: the index is downloaded, and per-entry keys repeat for every posting.
 * Facts only: `reposted` is a count, `firstSeen` and `postedAt` are dates. No verdict fields.
 * Money is integer minor units per YEAR; `per` keeps the period the posting was written in.
 */

const SkillSlugSchema = SkillSlug;

/**
 * `postings.skills` (compact JSON). Keys:
 * - `r`: required skills
 * - `o`: one-of groups (any one of a group is enough)
 * - `n`: nice-to-have skills
 * - `y`: lowest years of experience asked, or null
 */
export const FitSkillsSchema = z.object({
  r: z.array(SkillSlugSchema),
  o: z.array(z.array(SkillSlugSchema)),
  n: z.array(SkillSlugSchema),
  y: z.number().int().nonnegative().nullable(),
  /** Other facts the posting states ("on-call", "no visa sponsorship"). Left out when there are none. */
  f: z.array(z.enum(JOB_FACTS)).optional(),
});
export type FitSkills = z.infer<typeof FitSkillsSchema>;

/** Compact pay: integer minor units per year, with the period the posting used. */
export const FitPaySchema = z.object({
  /** Lowest annual amount, minor units. */
  lo: z.number().int().nonnegative().nullable(),
  /** Highest annual amount, minor units. */
  hi: z.number().int().nonnegative().nullable(),
  /** ISO 4217. */
  cur: z.string().length(3),
  /** The period the posting stated. */
  per: z.enum(["year", "month", "hour"]),
});
export type FitPay = z.infer<typeof FitPaySchema>;

/** Where the posting's location text points: the country filter (R7). */
export const FitCountrySchema = z.enum(["us", "other", "unstated"]);
export type FitCountry = z.infer<typeof FitCountrySchema>;

/**
 * One open, tagged posting. Keys:
 * - `i` id, `t` title, `c` index into the part's `companies`, `u` link
 * - `l` location text, `r` remote, `k` country
 * - `s` skills, `p` pay (or null), `pa` posted date (or null), `fs` first seen
 * - `rp` repost count, `fc` true when the posting was seen on its board's first crawl
 */
export const FitEntrySchema = z.object({
  i: z.number().int().positive(),
  t: z.string(),
  c: z.number().int().nonnegative(),
  u: z.string(),
  l: z.string().nullable(),
  r: z.boolean(),
  k: FitCountrySchema,
  s: FitSkillsSchema,
  p: FitPaySchema.nullable(),
  pa: z.iso.datetime().nullable(),
  fs: z.iso.datetime(),
  rp: z.number().int().nonnegative(),
  fc: z.boolean(),
});
export type FitEntry = z.infer<typeof FitEntrySchema>;

/** A company listed once per part. `lc` is the last successful check, or null. */
export const FitCompanySchema = z.object({
  name: z.string(),
  slug: z.string(),
  lc: z.iso.datetime().nullable(),
});
export type FitCompany = z.infer<typeof FitCompanySchema>;

/** One downloadable part of the index, under 1.5 MB. Entries reference `companies` by position. */
export const FitIndexPartSchema = z.object({
  companies: z.array(FitCompanySchema),
  entries: z.array(FitEntrySchema),
});
export type FitIndexPart = z.infer<typeof FitIndexPartSchema>;

/** `GET /v1/fit/index`: the list of parts and how they were built. */
export const FitIndexManifestSchema = z.object({
  version: z.number().int().positive(),
  builtAt: z.iso.datetime(),
  /** How skills were grouped: by class (required, one-of, nice), "asks" (asks for vs nice to have, any-of groups kept) or as mentions only. */
  mode: z.enum(["classes", "asks", "mentions"]),
  parts: z.array(
    z.object({
      name: z.string(),
      remote: z.boolean(),
      bytes: z.number().int().nonnegative(),
      count: z.number().int().nonnegative(),
    }),
  ),
});
export type FitIndexManifest = z.infer<typeof FitIndexManifestSchema>;
