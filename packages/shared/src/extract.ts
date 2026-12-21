import type { RoleFamily } from "./role";
import type { SkillSlug } from "./skills";
import { findSkillMentions, splitSentences, type SkillMention } from "./skillMatch";

/**
 * Stack fit extraction (spec R2). Pure and rule-based: posting text in, skills asked of the
 * candidate out. No network, no clock, no AI.
 *
 * - Section headings decide required vs nice ("Requirements", "Nice to have"). Responsibility
 *   sections count as required: the role does that work.
 * - "A, B or C" and "such as A, B, C" lists become `one_of` groups.
 * - Company stack blurbs ("our stack is...", "About us") are left out entirely.
 * - A skill in the title is required. Negation ("no Java needed") removes a skill.
 * - Strongest class wins per skill: required over one_of over nice.
 */

export interface ExtractedSkills {
  required: SkillSlug[];
  one_of: SkillSlug[][];
  nice: SkillSlug[];
  /** Lowest years of experience asked, or null. */
  years: number | null;
}

/** Roles that get tagged (spec R3). */
const TAGGED_ROLES: ReadonlySet<string> = new Set([
  "software",
  "data",
  "ml_ai",
  "infra",
  "security",
  "mobile",
]);

export function isTaggedRole(role: RoleFamily | string): boolean {
  return TAGGED_ROLES.has(role);
}

type Mode = "req" | "nice" | "skip";

/* ───────────── headings ───────────── */

const NICE_LABEL =
  /\b(?:nice[- ]to[- ]haves?|bonus(?:es)?|preferred|pluses|plus|extra credit|desirable|good to have|great to have|would be great|ideal(?:ly)?|bonus points)\b/;
const SKIP_LABEL =
  /^(?:about (?!you\b|the role\b|this role\b|the job\b|the position\b|your\b)|who we are\b|our (?:story|mission|values|culture|team|stack|tech|technology|company|customers|products?)\b|(?:our |the )?tech(?:nology|nologies)? stack\b|(?:technologies|tools|languages|technology) (?:we|that we) (?:use|work with)\b|what we use\b|benefits\b|perks\b|compensation\b|salary\b|pay\b|why (?:join|work|you)|what we offer\b|equal opportunity\b|how we work\b|life at\b|company overview\b|the company\b|location\b|our commitment\b|privacy\b)/;
const REQ_LABEL =
  /\b(?:requirements?|qualifications?|what you(?: will|'ll)? (?:bring|need|have|do|work on)|you(?: will|'ll)? (?:have|bring|need|do)|must[- ]haves?|minimum|basic|required|who you are|about you|about the role|about this role|what we(?: are|'re) looking for|looking for|skills?|experience|your background|ideal candidate|we expect|responsibilities|the role|your role|in this role|day[- ]to[- ]day|duties|the job|role overview|key responsibilities)\b/;

function classifyLabel(label: string): Mode | null {
  const lower = label
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[^a-z' -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!lower || lower.split(" ").length > 8) return null;
  if (NICE_LABEL.test(lower)) return "nice";
  if (SKIP_LABEL.test(lower)) return "skip";
  if (REQ_LABEL.test(lower)) return "req";
  return null;
}

/* ───────────── sentence cues ───────────── */

const NICE_CUE =
  /\b(?:nice[- ]to[- ]have|a plus|are a plus|a bonus|is a bonus|bonus points?|preferred|ideally|a nice[- ]to|would be (?:great|nice|helpful|an advantage)|an advantage|an asset|big plus|extra credit|desirable)\b|(?<!strong |deep |solid |good |extensive |working |proven )\b(?:familiarity with|familiar with|exposure to)\b|\(plus\)|\(bonus\)/i;

const BLURB_CUE =
  /\bour (?:\w+ ){0,2}(?:stack|codebase|infrastructure)\b|\bour (?:\w+ ){0,2}(?:platform|product|systems?|services?|backend|frontend)\s+(?:is|are|runs?|was|were)\b|\b(?:we|our (?:team|engineers?|teams))\s+(?:currently )?(?:use|uses|run|runs|are built|is built|built|build|work with|works with|leverage|leverages|rely on|are using|are written)\b|\b(?:we|company|platform) (?:is|are) (?:built|written|running|powered)\b/i;

/** A sentence that speaks to the candidate overrides a blurb cue. */
const CANDIDATE_CUE =
  /\byou(?:'ll|’ll| will| have| should| must| need| bring)?\b|\bcandidates?\b|\bapplicants?\b|\bproficien|\bexperience (?:with|in)\b|\bexpertise\b|\bknowledge of\b|\bmust\b|\brequired\b/i;

const NEGATION_PREFIX =
  /\b(?:no|without|never)\b(?=[^.]{0,40}?\b(?:experience|needed|required|knowledge|need|necessary)\b)|\b(?:don't|do not|won't|will not|doesn't|does not|not) (?:need|require|expect)\b|\bno need (?:for|to know)\b/i;
const NEGATION_SUFFIX =
  /\b(?:is|are|will be|isn't|aren't) (?:not|never) (?:required|needed|necessary|expected|a must)\b|\b(?:is|are) not (?:an? )?(?:requirement|must)\b|\bnot required\b/i;

/* ───────────── one-of grouping ───────────── */

const CONNECTOR = /^(?:[\s,/|&]|\bor\b|\band\b|\band\/or\b)*$/i;
const LIST_LEAD =
  /(?:such as|e\.?g\.?|for example|one of|any of|either|at least one(?: of)?|like)[\s:,(]*$/i;

interface Piece {
  slugs: SkillSlug[];
  oneOf: boolean;
}

/** Turn a sentence's mentions into pieces: lists joined by "or" / "such as" are one-of groups. */
function pieces(sentence: string, mentions: SkillMention[]): Piece[] {
  const out: Piece[] = [];
  let i = 0;
  while (i < mentions.length) {
    const run = [mentions[i]!];
    let j = i + 1;
    while (j < mentions.length) {
      const prev = run[run.length - 1]!;
      const next = mentions[j]!;
      if (next.index < prev.end) {
        j++; // overlapping alias of the same phrase ("Ruby on Rails" and "Ruby")
        continue;
      }
      if (!CONNECTOR.test(sentence.slice(prev.end, next.index))) break;
      run.push(next);
      j++;
    }
    const slugs = [...new Set(run.map((m) => m.slug))];
    const first = run[0]!;
    const last = run[run.length - 1]!;
    const between = sentence.slice(first.end, last.index);
    const hasOr = /\bor\b|\band\/or\b/i.test(between);
    const lead = LIST_LEAD.test(sentence.slice(Math.max(0, first.index - 30), first.index));
    out.push({ slugs, oneOf: slugs.length >= 2 && (hasOr || lead) });
    i = j;
  }
  return out;
}

/* ───────────── years ───────────── */

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  fifteen: 15,
};
const NUM = `\\d{1,2}|${Object.keys(WORD_NUMBERS).join("|")}`;
const YEARS_RE = new RegExp(
  `\\b(${NUM})\\s*\\+?\\s*(?:(?:-|–|—|to|t0)\\s*(?:${NUM})\\s*\\+?\\s*)?(?:years?|yrs?)\\b`,
  "gi",
);
const COMPANY_HISTORY =
  /\bfounded\b|\bestablished\b|\bsince (?:19|20)\d\d\b|\bfor (?:over|more than|nearly|almost) \d+ years\b|\bin business\b|\byears ago\b|\byears? (?:of|in) (?:history|growth|innovation|operation)\b|\byear[- ]over[- ]year\b|\bover the (?:past|last|next) \d+ years\b|\bmore than \d+ years\b|\bfor \d+ years\b/i;

function yearsIn(sentence: string): number[] {
  if (COMPANY_HISTORY.test(sentence)) return [];
  const found: number[] = [];
  for (const m of sentence.matchAll(YEARS_RE)) {
    const raw = m[1]!.toLowerCase();
    const n = WORD_NUMBERS[raw] ?? Number(raw);
    if (n <= 30) found.push(n);
  }
  return found;
}

/* ───────────── main ───────────── */

export function extractSkills(text: string, title: string): ExtractedSkills {
  const order: SkillSlug[] = [];
  const groups: SkillSlug[][] = [];
  const requiredSet = new Set<SkillSlug>();
  const niceSet = new Set<SkillSlug>();
  const years: number[] = [];

  const note = (slug: SkillSlug) => {
    if (!order.includes(slug)) order.push(slug);
  };
  const addSkill = (slug: SkillSlug, nice: boolean) => {
    note(slug);
    (nice ? niceSet : requiredSet).add(slug);
  };

  // Title: required, no negation.
  for (const mention of findSkillMentions(title)) addSkill(mention.slug, false);

  let mode: Mode = "req";
  const handle = (sentenceIn: string) => {
    let sentence = sentenceIn;
    // Inline label such as "Preferred: Spark" or "Requirements: 3+ years".
    const colon = sentence.indexOf(":");
    if (colon > 0 && colon <= 60) {
      const label = classifyLabel(sentence.slice(0, colon));
      if (label) {
        sentence = sentence.slice(colon + 1).trim();
        if (!sentence) {
          mode = label;
          return;
        }
        // A blurb label with text after it covers this sentence only; other labels set the section.
        if (label === "skip") return;
        mode = label;
      }
    }
    if (mode === "skip") return;
    if (BLURB_CUE.test(sentence) && !CANDIDATE_CUE.test(sentence)) return;

    const nice = mode === "nice" || NICE_CUE.test(sentence);
    if (!nice) years.push(...yearsIn(sentence));

    let kept = findSkillMentions(sentence);
    if (!kept.length) return;

    // Negation drops the skills it governs.
    const prefix = NEGATION_PREFIX.exec(sentence);
    if (prefix) kept = kept.filter((m) => m.index < prefix.index);
    const suffix = NEGATION_SUFFIX.exec(sentence);
    if (suffix) kept = kept.filter((m) => m.index > suffix.index);

    for (const piece of pieces(sentence, kept)) {
      if (piece.oneOf && !nice) {
        for (const slug of piece.slugs) note(slug);
        groups.push(piece.slugs);
      } else {
        for (const slug of piece.slugs) addSkill(slug, nice);
      }
    }
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/^[\s•·*\u2022-]+/, "").trim();
    if (!line) continue;
    // A whole line that is just a heading changes the mode and carries no skills.
    const bare = line.replace(/:\s*$/, "");
    const words = bare.split(" ").length;
    const headingShaped = !/\d|[.!?]$/.test(bare) && (line.endsWith(":") ? words <= 8 : words <= 5);
    if (headingShaped) {
      const label = classifyLabel(bare);
      if (label && findSkillMentions(bare).length === 0) {
        mode = label;
        continue;
      }
    }
    for (const sentence of splitSentences(line)) handle(sentence);
  }

  // Strongest class wins: required, then one_of, then nice.
  const one_of: SkillSlug[][] = [];
  const inGroup = new Set<SkillSlug>();
  const seen = new Set<string>();
  for (const group of groups) {
    const members = [...new Set(group)].filter((s) => !requiredSet.has(s));
    if (members.length < 2) continue;
    const key = [...members].sort().join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    one_of.push(members);
    for (const s of members) inGroup.add(s);
  }

  return {
    required: order.filter((s) => requiredSet.has(s)),
    one_of,
    nice: order.filter((s) => niceSet.has(s) && !requiredSet.has(s) && !inGroup.has(s)),
    years: years.length ? Math.min(...years) : null,
  };
}
