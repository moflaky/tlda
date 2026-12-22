import type { FitCountryFilter, FitSort, SkillSlug } from "@tlda/shared";
import { SKILLS, skillBySlug } from "./sharedValues";

/** The `/fit` search as it lives in the address: `?skills=csharp,azure&min=3&remote=1&country=us&sort=pay`. */
export interface FitSearch {
  skills: SkillSlug[];
  /** Slugs in the address that are not in the vocabulary. Ignored, but named on the page. */
  unknown: string[];
  min: number;
  remote: boolean;
  /** Only meaningful with `remote`; "any" otherwise. */
  country: FitCountryFilter;
  sort: FitSort;
}

/** Sort choices in menu order. The first is the default and stays out of the address. */
export const SORTS: ReadonlyArray<{ value: FitSort; label: string }> = [
  { value: "misses", label: "Fewest missing skills" },
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "pay", label: "Highest pay" },
  { value: "years", label: "Fewest years asked" },
];

/** The example search the empty page offers: four skills, remote, US, at least 3 in common. */
export const FIT_EXAMPLE = "/fit?skills=typescript,react,nodejs,postgresql&remote=1&country=us";

export const DEFAULT_MIN = 3;
export const MAX_MIN = 10;

/** "Skills in common" choices: never more than the visitor picked, since a job cannot match more than that. */
export function minChoices(picked: number): { value: string; label: string }[] {
  const top = Math.min(picked, MAX_MIN);
  return Array.from({ length: top }, (_, i) => ({
    value: String(i + 1),
    label: i + 1 === picked ? `All ${picked}` : `At least ${i + 1}`,
  }));
}
export const MAX_SKILLS = 30;
export const PAGE_SIZE = 50;

export function parseFitSearch(search: string): FitSearch {
  const q = new URLSearchParams(search);
  const skills: SkillSlug[] = [];
  const unknown: string[] = [];
  for (const raw of (q.get("skills") ?? "").split(",")) {
    const slug = raw.trim().toLowerCase();
    if (!slug) continue;
    if (skillBySlug(slug)) {
      if (!skills.includes(slug as SkillSlug) && skills.length < MAX_SKILLS) {
        skills.push(slug as SkillSlug);
      }
    } else if (!unknown.includes(slug) && unknown.length < 10) {
      unknown.push(slug.slice(0, 40));
    }
  }
  const n = Number.parseInt(q.get("min") ?? "", 10);
  const min = Number.isFinite(n) ? Math.min(MAX_MIN, Math.max(1, n)) : DEFAULT_MIN;
  const remote = q.get("remote") === "1";
  const country = remote && q.get("country") === "us" ? "us" : "any";
  const sort = SORTS.find((o) => o.value === q.get("sort"))?.value ?? "misses";
  return { skills, unknown, min, remote, country, sort };
}

/** The query string for a search (with the leading `?`), or "" when nothing is set. */
export function fitQuery(s: Omit<FitSearch, "unknown">): string {
  const q = new URLSearchParams();
  if (s.skills.length) q.set("skills", s.skills.join(","));
  if (s.min !== DEFAULT_MIN) q.set("min", String(s.min));
  if (s.remote) {
    q.set("remote", "1");
    if (s.country === "us") q.set("country", "us");
  }
  if (s.sort !== "misses") q.set("sort", s.sort);
  const text = q.toString().replace(/%2C/g, ",");
  return text ? `?${text}` : "";
}

/**
 * Skills whose label, slug or alias contains the text. Starts-with matches come first. Skills in `skip` (the ones
 * already picked) are left out before the limit, so more matches move up as the visitor picks.
 */
export function findSkills(
  text: string,
  skip: readonly string[] = [],
  limit = 12,
): (typeof SKILLS)[number][] {
  const t = text.trim().toLowerCase();
  if (!t) return [];
  const scored: { skill: (typeof SKILLS)[number]; rank: number }[] = [];
  for (const skill of SKILLS) {
    if (skip.includes(skill.slug)) continue;
    const names = [skill.label, skill.slug, ...skill.aliases].map((n) => n.toLowerCase());
    if (names.some((n) => n.startsWith(t))) scored.push({ skill, rank: 0 });
    else if (names.some((n) => n.includes(t))) scored.push({ skill, rank: 1 });
  }
  return scored
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map((s) => s.skill);
}

export function skillLabel(slug: string): string {
  return skillBySlug(slug)?.label ?? slug;
}

/** "Java or Python". */
export function orLabel(options: readonly string[]): string {
  return options.map(skillLabel).join(" or ");
}

/** Whole days between an ISO time and now, never negative. */
export function daysSince(iso: string, now: number): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : Math.max(0, Math.floor((now - t) / 86_400_000));
}

/** Which controls to loosen when nothing matches. Only the ones that are tightening the search. */
export function loosenHints(s: Pick<FitSearch, "skills" | "min" | "remote" | "country">): string[] {
  const hints: string[] = [];
  if (Math.min(s.min, s.skills.length) > 1) hints.push("Lower the minimum.");
  if (s.remote && s.country === "us") hints.push("Look for remote jobs in any country.");
  if (s.remote) hints.push("Look anywhere, not only remote.");
  if (s.skills.length < 3) hints.push("Add more skills.");
  return hints;
}
