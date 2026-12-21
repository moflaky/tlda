import { SKILLS, type SkillSlug } from "./skills";

/** One skill mention in a sentence. `index`/`end` are character offsets into that sentence. */
export interface SkillMention {
  slug: SkillSlug;
  index: number;
  end: number;
}

/** Escape a literal alias for use inside a RegExp. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/** Whole-token alias match, per the rules in skills.ts. Global so every occurrence is found. */
function aliasPattern(alias: string): RegExp {
  return new RegExp(`(?<![\\w+#&.-])${escapeRegExp(alias)}(?![\\w+#&]|-(?!(?:powered|based|first|native|driven|enabled|compatible)\\b))`, "gi");
}

interface CompiledSkill {
  slug: SkillSlug;
  patterns: RegExp[];
  require: readonly RegExp[] | undefined;
}

const COMPILED: CompiledSkill[] = SKILLS.map((skill) => ({
  slug: skill.slug as SkillSlug,
  patterns: skill.aliases.map(aliasPattern),
  require: skill.context?.require,
}));

/** Sentences end at . ! ? ; or a newline. Abbreviations like "e.g." do not end one. */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<!\b[eE]\.g\.|\b[iI]\.e\.)(?<!\b[eE]\.g|\b[iI]\.e|\betc|\bvs)(?<=[.!?;])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Every skill mention in one sentence, applying each skill's context rule. Sorted by position. */
export function findSkillMentions(sentence: string): SkillMention[] {
  const out: SkillMention[] = [];
  for (const skill of COMPILED) {
    if (skill.require && !skill.require.some((re) => re.test(sentence))) continue;
    for (const pattern of skill.patterns) {
      pattern.lastIndex = 0;
      for (const m of sentence.matchAll(pattern)) {
        out.push({ slug: skill.slug, index: m.index, end: m.index + m[0].length });
      }
    }
  }
  return out.sort((a, b) => a.index - b.index || b.end - a.end);
}

/** Slugs whose alias matches the text, applying each skill's sentence-level context rule. */
export function skillsIn(text: string): Set<SkillSlug> {
  const found = new Set<SkillSlug>();
  for (const sentence of splitSentences(text)) {
    for (const mention of findSkillMentions(sentence)) found.add(mention.slug);
  }
  return found;
}
