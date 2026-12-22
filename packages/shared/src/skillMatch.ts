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
  inList: boolean;
}

const COMPILED: CompiledSkill[] = SKILLS.map((skill) => ({
  slug: skill.slug as SkillSlug,
  patterns: skill.aliases.map(aliasPattern),
  require: skill.context?.require,
  inList: skill.context?.inList ?? false,
}));

/** Sentences end at . ! ? ; or a newline. Abbreviations like "e.g." do not end one. */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<!\b[eE]\.g\.|\b[iI]\.e\.)(?<!\b[eE]\.g|\b[iI]\.e|\betc|\bvs)(?<=[.!?;])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** What separates two items of a list: commas, slashes, "and", "or". Never a bare space. */
const LIST_GAP = /^\s*(?:[,/|&]\s*(?:(?:and\/or|and|or)\s+)?|(?:and\/or|and|or)\s+)$/i;
/** What may follow the last item of a list. "Python, Go above and beyond" is not a list ending in Go. */
const LIST_END = /^\s*(?:$|[,/|&().;:]|(?:and|or)\b)/i;

/** True when `m` is written as a name and sits beside one of `known` in a list. */
function besideKnown(sentence: string, m: SkillMention, known: readonly SkillMention[]): boolean {
  if (!/^\p{Lu}/u.test(sentence.slice(m.index, m.end))) return false;
  return known.some(
    (k) =>
      k.slug !== m.slug &&
      ((k.index >= m.end && LIST_GAP.test(sentence.slice(m.end, k.index))) ||
        (k.end <= m.index &&
          LIST_GAP.test(sentence.slice(k.end, m.index)) &&
          LIST_END.test(sentence.slice(m.end)))),
  );
}

/** Every skill mention in one sentence, applying each skill's context rule. Sorted by position. */
export function findSkillMentions(sentence: string): SkillMention[] {
  const out: SkillMention[] = [];
  /** Ambiguous names whose context rule failed: they may still count beside a known skill in a list. */
  let unsure: SkillMention[] = [];
  for (const skill of COMPILED) {
    const sure = !skill.require || skill.require.some((re) => re.test(sentence));
    if (!sure && !skill.inList) continue;
    for (const pattern of skill.patterns) {
      pattern.lastIndex = 0;
      for (const m of sentence.matchAll(pattern)) {
        (sure ? out : unsure).push({
          slug: skill.slug,
          index: m.index,
          end: m.index + m[0].length,
        });
      }
    }
  }
  // Repeat, so "Go, Rust, Kafka" reaches Go through Rust.
  for (let found = unsure; found.length > 0 && unsure.length > 0;) {
    found = unsure.filter((m) => besideKnown(sentence, m, out));
    out.push(...found);
    unsure = unsure.filter((m) => !found.includes(m));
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
