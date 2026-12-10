/** Pure text normalizers for job memory. No clock, no randomness. */
import { normalizeText } from "@tlda/shared";

const COMPANY_SUFFIXES = new Set([
  "inc",
  "llc",
  "ltd",
  "corp",
  "corporation",
  "co",
  "company",
  "gmbh",
  "plc",
]);

const TITLE_ABBREVIATIONS: Record<string, string> = { sr: "senior", jr: "junior" };

/** Lowercase, strip diacritics. */
function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase();
}

/** SPEC §4.1 step 2. Lives in @tlda/shared so the extension hashes resumes identically. */
export const normalizeJobText = normalizeText;

/** SPEC §4.4: lowercase, strip punctuation, drop trailing legal suffixes, collapse whitespace. */
export function normalizeCompany(name: string): string {
  const words = fold(name)
    .replace(/['\u2019&.]/g, "")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  while (words.length > 1 && COMPANY_SUFFIXES.has(words[words.length - 1]!)) words.pop();
  return words.join(" ");
}

/** Title key for narrowing repost candidates: drops parentheticals, expands sr/jr. */
export function normalizeTitle(title: string): string {
  return fold(title)
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => TITLE_ABBREVIATIONS[w] ?? w)
    .join(" ");
}
