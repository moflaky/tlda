import type { RoleFamily } from "./role";
import type { SkillSlug } from "./skills";
import { SKILLS, skillBySlug } from "./skills";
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

/** Headings that describe the work, not the ask. A skill only named there is a weaker requirement. */
const DUTY_LABEL =
  /\b(?:responsibilit\w*|what you(?:'ll| will)? (?:do|work on)|day[- ]to[- ]day|duties|in this role|key responsibilities|you(?:'ll| will) (?:do|work on))\b/;

/* ───────────── headings ───────────── */

const NICE_LABEL =
  /\b(?:nice[- ]to[- ]haves?|bonus(?:es)?|preferred|pluses|plus|extra credit|desirable|good to have|great to have|would be great|ideal(?:ly)?|bonus points|not required|valued|optional|competitive edge|beneficial|good to know|differentiators?|additional)\b/;
const SKIP_LABEL =
  /^(?:about (?!you\b|the role\b|this role\b|the job\b|the position\b|your\b)|who we are\b|our (?:story|mission|values|culture|team|stack|tech|technology|company|customers|products?)\b|(?:our |the )?tech(?:nology|nologies)? stack\b|(?:technologies|tools|languages|technology) (?:we|that we) (?:use|work with)\b|what we use\b|benefits\b|perks\b|compensation\b|salary\b|pay\b|why (?:join|work|you)|what we offer\b|equal opportunity\b|how we work\b|life at\b|company overview\b|the company\b|location\b|our commitment\b|privacy\b)/;
const REQ_LABEL =
  /\b(?:requirements?|qualifications?|what you(?: will|'ll)? (?:bring|need|have|do|work on)|you(?: will|'ll)? (?:have|bring|need|do)|must[- ]haves?|minimum|basic|required|who you are|about you|about the role|about this role|what we(?: are|'re) looking for|looking for|essential|skills?|experience|your background|ideal candidate|we expect|responsibilities|the role|your role|in this role|day[- ]to[- ]day|duties|the job|role overview|key responsibilities)\b/;

function classifyLabel(label: string): Mode | null {
  const lower = label
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[^a-z' -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!lower || lower.split(" ").length > 10) return null;
  if (NICE_LABEL.test(lower)) return "nice";
  if (SKIP_LABEL.test(lower) || /\btech(?:nology)? stack\b/.test(lower)) return "skip";
  if (REQ_LABEL.test(lower)) return "req";
  return null;
}

/* ───────────── sentence cues ───────────── */

const NICE_CUE =
  /\b(?:nice[- ]to[- ]have|a plus|are a plus|a bonus|is a bonus|bonus points?|preferred|ideally|a nice[- ]to|would be (?:great|nice|helpful|an advantage)|an advantage|an asset|big plus|extra credit|desirable|beneficial|helpful|is welcome|are welcome|welcome|valued|a differentiator|competitive edge|nice to know|(?:significant|strong|real) plus)\b|(?<!strong |deep |solid |good |extensive |working |proven )\b(?:familiarity with|familiar with|exposure to)\b|\(plus\)|\(bonus\)/i;

const BLURB_CUE =
  /\b(?:primarily|mostly|mainly|largely) (?:written|built|developed) (?:in|with|on)\b|\bwritten (?:primarily |mostly )?in\b|\bour (?:\w+ ){0,2}(?:stack|codebase|infrastructure)\b|\bour (?:\w+ ){0,2}(?:platform|product|systems?|services?|backend|frontend)\s+(?:is|are|runs?|was|were)\b|\b(?:we|our (?:team|engineers?|teams))\s+(?:currently )?(?:use|uses|run|runs|are built|is built|built|build|work with|works with|leverage|leverages|rely on|are using|are written)\b|\b(?:we|company|platform) (?:is|are) (?:built|written|running|powered)\b/i;

/** A sentence that speaks to the candidate overrides a blurb cue. */
const CANDIDATE_CUE =
  /\byou(?:'ll|’ll| will| have| should| must| need| bring)?\b|\bcandidates?\b|\bapplicants?\b|\bproficien|\bexperience (?:with|in)\b|\bexpertise\b|\bknowledge of\b|\bmust\b|\brequired\b/i;

const NEGATION_PREFIX =
  /\b(?:no|without|never)\b(?=[^.]{0,40}?\b(?:experience|needed|required|knowledge|need|necessary)\b)|\b(?:don't|do not|won't|will not|doesn't|does not|not) (?:need|require|expect)\b|\bno need (?:for|to know)\b/i;
const NEGATION_SUFFIX =
  /\b(?:is|are|will be|isn't|aren't) (?:not|never) (?:required|needed|necessary|expected|a must)\b|\b(?:is|are) not (?:an? )?(?:requirement|must)\b|\bnot required\b/i;

/* ───────────── one-of grouping ───────────── */

const CONNECTOR = /^(?:[\s,/|&(]|\bor\b|\band\b|\band\/or\b)*$/i;
const LIST_LEAD =
  /(?:such as|e\.?g\.?|for example|for instance|one of|any of|either|at least one(?: of)?|like|ideally|i\.e\.)[\s:,(]*$/i;
/** "Java, Python or similar": an open-ended list means any of the named ones. */
const OPEN_TAIL =
  /^[\s,)]*(?:(?:or|and\/or|and|\/)\s+)?(?:similar|equivalent|comparable|other|another|related|etc\b|any\b|the like|a comparable|an equivalent)/i;

/** Interchangeable tool families inside the cloud-ops group; other groups use their own group. */
const OPS_FAMILIES: readonly (readonly string[])[] = [
  ["aws", "azure", "gcp"],
  ["prometheus", "grafana"],
  ["jenkins", "githubactions", "cicd"],
  ["terraform", "pulumi", "ansible", "cloudformation", "opentofu", "bicep", "cdk", "chef", "puppet"],
  ["datadog", "newrelic", "splunk", "grafana", "prometheus", "opentelemetry", "elk", "sentry"],
  ["jenkins", "githubactions", "gitlab", "circleci", "buildkite", "cicd", "argocd"],
  ["github", "gitlab", "bitbucket"],
];
/** Groups whose members add up rather than replace each other: "(SOC 2, HIPAA)", "(I2C, SPI)". */
const ADDITIVE_GROUPS = new Set<string>(["security", "networking", "hardware"]);
const CLOUDS = new Set(["aws", "azure", "gcp"]);

/** True when every slug is a peer of the others, so a list of them reads as alternatives. */
function sameFamily(slugs: SkillSlug[]): boolean {
  if (slugs.length < 2) return false;
  const groups = new Set(slugs.map((s) => skillBySlug(s)?.group));
  if (groups.size !== 1) return false;
  const group = [...groups][0]!;
  if (ADDITIVE_GROUPS.has(group)) return false;
  if (group !== "cloud-ops") return true;
  return OPS_FAMILIES.some((fam) => slugs.every((s) => fam.includes(s)));
}

/** A list-introducing word ("such as", "e.g.", "tools like") earlier in the same clause. */
const LEAD_ANY =
  /\b(?:such as|e\.?g\.?|for example|for instance|i\.e\.|(?:tools|technologies|frameworks|languages|platforms|libraries|databases|services|systems|stacks?) like)\b/i;
function hasLead(sentence: string, index: number): boolean {
  const clause = sentence.slice(Math.max(0, index - 90), index);
  const cut = Math.max(clause.lastIndexOf(")"), clause.lastIndexOf(";"));
  return LEAD_ANY.test(clause.slice(cut + 1));
}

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
    // A list of bare alternatives written with slashes: "Python/Bash", "MySQL/Postgres".
    const slash = /\//.test(between) && !/[,&]|\band\b/i.test(between);
    const before = sentence.slice(Math.max(0, first.index - 40), first.index);
    const lead = LIST_LEAD.test(before) || hasLead(sentence, first.index);
    const rest = sentence.slice(last.end, last.end + 60).split(/[.;)]/)[0]!;
    const open = OPEN_TAIL.test(rest) || /,\s*(?:\w+ ?){1,3},\s*(?:or|and\/or)\s+(?:similar|equivalent|comparable|other|another)\b/i.test(rest);
    // A parenthesised list after a category word: "cloud (AWS, Azure, GCP)", "RDS (MySQL/Postgres)".
    const open0 = sentence.lastIndexOf("(", first.index);
    const inParen =
      open0 > sentence.lastIndexOf(")", first.index) && /[,/]/.test(sentence.slice(open0, sentence.indexOf(")", open0) + 1 || undefined));
    const paren =
      slugs.length >= 2
        ? /[\w)]\s*\($/.test(sentence.slice(0, first.index)) &&
          /^[^()]*\)/.test(sentence.slice(last.end)) &&
          sameFamily(slugs)
        : inParen && CLOUDS.has(slugs[0]!);
    // A bare list of tools after an "(e.g." style lead without brackets is covered by `lead`.
    out.push({
      slugs,
      oneOf:
        slugs.length >= 2
          ? hasOr || lead || open || slash || paren || (slugs.length >= 2 && slugs.every((x) => CLOUDS.has(x)))
          : lead || paren || (open && /,/.test(sentence.slice(Math.max(0, first.index - 25), last.end + 25))),
    });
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
  `\\b(${NUM})\\s*(?:\\(\\d{1,2}\\)\\s*)?\\+?\\s*(?:(?:-|–|—|to|t0)\\s*(?:${NUM})\\s*\\+?\\s*)?(?:years?|yrs?)\\b`,
  "gi",
);
const COMPANY_HISTORY =
  /\bfounded\b|\bestablished\b|\bsince (?:19|20)\d\d\b|\bfor (?:over|more than|nearly|almost) \d+ years\b|\bin business\b|\byears ago\b|\byears? (?:of|in) (?:history|growth|innovation|operation)\b|\byear[- ]over[- ]year\b|\bover the (?:past|last|next) \d+ years\b|\bmore than \d+ years\b|\bfor \d+ years\b|\b(?:in|within) the (?:past|last|next) \w+ years\b|\b(?:combin\w*|we(?:'ve| have)|our|we're|we are)\b[^.]{0,50}\d+\+? years\b|\b(?:retain|retention|retained|kept|stored|deleted)\b|\bcandidate pool\b|\bper years?\b|\bpolygraph\b/i;
function yearsIn(sentenceIn: string): number[] {
  if (COMPANY_HISTORY.test(sentenceIn)) return [];
  // Drop "or nine years in lieu of a degree": a substitute figure, not the ask.
  const sentence = sentenceIn.replace(/\bor\s+(?:\w+\s+\(\d+\)|\w+)\s+years?[^.]*?\bin lieu\b[^.]*/i, "");

  YEARS_RE.lastIndex = 0;
  const found: number[] = [];
  for (const m of sentence.matchAll(YEARS_RE)) {
    const raw = m[1]!.toLowerCase();
    const n = WORD_NUMBERS[raw] ?? Number(raw);
    if (n <= 30) found.push(n);
  }
  return found;
}

/* ───────────── main ───────────── */

const CERT = /\bcertifi(?:ed|cations?|cates?)\b/i;
const REQ_WORD = /\b(?:required|must|essential|mandatory|needed)\b/i;

function labelText(label: string): string {
  return label
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[^a-z' -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Products that share no name with the company that makes them. */
const MAKERS = new Map<string, readonly SkillSlug[]>([
  ["anthropic", ["claude", "claudecode", "mcp"]],
  ["openai", ["codex"]],
  ["elastic", ["elasticsearch", "kibana", "elk"]],
  ["slack", ["salesforce"]],
]);
const bare = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const MAKER_OF = new Map<string, SkillSlug>(
  SKILLS.flatMap((s) => s.aliases.map((a) => [bare(a), s.slug as SkillSlug] as const)),
);

/** Skills that are the company's own product. Its postings name them as "about us", not as something to know. */
function ownProducts(company: string): Set<SkillSlug> {
  const name = bare(company);
  const own = MAKER_OF.get(name);
  return new Set([...(own ? [own] : []), ...(MAKERS.get(name) ?? [])]);
}

/** `company` is the board token or name; when given, the company's own products are left out. */
export function extractSkills(text: string, title: string, company = ""): ExtractedSkills {
  const own = ownProducts(company);
  const mentionsIn = (s: string) => findSkillMentions(s).filter((m) => !own.has(m.slug));
  const order: SkillSlug[] = [];
  const groups: SkillSlug[][] = [];
  const requiredSet = new Set<SkillSlug>();
  /** Required only by lines about the work ("responsibilities"); a one-of group elsewhere wins. */
  const dutySet = new Set<SkillSlug>();
  const niceSet = new Set<SkillSlug>();
  const years: number[] = [];

  const note = (slug: SkillSlug) => {
    if (!order.includes(slug)) order.push(slug);
  };
  const addSkill = (slug: SkillSlug, nice: boolean, duty = false) => {
    note(slug);
    if (nice) niceSet.add(slug);
    else if (duty) dutySet.add(slug);
    else requiredSet.add(slug);
  };

  // Title: required, no negation.
  for (const mention of mentionsIn(title)) addSkill(mention.slug, false);

  let mode: Mode = "req";
  let duty = false;
  const setMode = (label: Mode, raw: string) => {
    mode = label;
    duty = label === "req" && DUTY_LABEL.test(labelText(raw));
  };

  /** Skills in one clause (a sentence, or part of one) filed under the given class. */
  const place = (sentence: string, nice: boolean) => {
    const niceCueHere = NICE_CUE.test(sentence);
    let kept = mentionsIn(sentence);
    if (!kept.length) return;

    // Negation drops the skills it governs.
    const prefix = NEGATION_PREFIX.exec(sentence);
    if (prefix) kept = kept.filter((m) => m.index < prefix.index);
    const suffix = niceCueHere ? null : NEGATION_SUFFIX.exec(sentence);
    if (suffix) kept = kept.filter((m) => m.index > suffix.index);

    for (const piece of pieces(sentence, kept)) {
      if (piece.oneOf && !nice) {
        for (const slug of piece.slugs) note(slug);
        groups.push(piece.slugs);
      } else {
        for (const slug of piece.slugs) addSkill(slug, nice, duty);
      }
    }
  };

  const handle = (sentenceIn: string) => {
    const saved = { mode, duty };
    let sentenceOnly = false;
    try {
      handleInner(sentenceIn, (flag) => {
        sentenceOnly = flag;
      });
    } finally {
      if (sentenceOnly) {
        mode = saved.mode;
        duty = saved.duty;
      }
    }
  };

  const handleInner = (sentenceIn: string, markOnly: (flag: boolean) => void) => {
    let sentence = sentenceIn;
    // Inline label such as "Preferred: Spark" or "Requirements: 3+ years".
    const colon = sentence.indexOf(":");
    if (colon > 0 && colon <= 60) {
      const head = sentence.slice(0, colon);
      const label = classifyLabel(head);
      if (label) {
        sentence = sentence.slice(colon + 1).trim();
        if (!sentence) {
          setMode(label, head);
          return;
        }
        // A blurb label with text after it covers this sentence only. So does a long or loose label
        // ("Offensive security skills: ...", "Preferred certifications in any of: ..."); only a
        // short section word ("Requirements:", "Preferred:") changes the section.
        if (label === "skip") return;
        // "5+ years of Go experience: you have built ...": the label itself is an ask.
        const niceHead = label === "nice" || mode === "nice" || NICE_CUE.test(head);
        if (!niceHead) years.push(...yearsIn(head));
        place(head, niceHead);
        const words = head.trim().split(/\s+/).length;
        const sectionWord = words <= 3 && (label !== "req" || mode !== "nice" || /requirement|qualification|responsib|must|required/i.test(head));
        if (!sectionWord) markOnly(true);
        if (sectionWord || !(label === "req" && mode === "nice")) setMode(label, head);
      }
    }
    if (mode === "skip") return;
    if (BLURB_CUE.test(sentence) && !CANDIDATE_CUE.test(sentence)) return;
    // Certification names ("AWS Certified ...") are credentials, not stack asks.
    if (CERT.test(sentence)) {
      if (mode !== "nice" && !NICE_CUE.test(sentence)) years.push(...yearsIn(sentence));
      return;
    }

    // A cue only reaches its own clause: "X - ideally Y", "AWS required, Azure beneficial".
    let clauses = sentence.split(/\s[-–—]\s|,?\s+(?=(?:ideally|preferably)\b)/i);
    if (clauses.length === 1 && NICE_CUE.test(sentence) && REQ_WORD.test(sentence) && sentence.includes(",")) {
      clauses = sentence.split(
        /,\s+(?=[^,]*\b(?:beneficial|preferred|a plus|helpful|welcome|bonus)\b)|,\s+(?=\S+ (?:is |are )?(?:required|must)\b)/i,
      );
    }
    const flags = clauses.map((clause) => mode === "nice" || NICE_CUE.test(clause));
    if (!flags.some(Boolean)) years.push(...yearsIn(sentence));
    else if (!flags.every(Boolean)) {
      clauses.forEach((clause, i) => {
        if (!flags[i]) years.push(...yearsIn(clause));
      });
    }
    clauses.forEach((clause, i) => place(clause, flags[i]!));
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/^[\s•·*\u2022●-]+/, "").trim();
    if (!line) continue;
    // A whole line that is just a heading changes the mode and carries no skills.
    const bare = line.replace(/:\s*$/, "");
    const words = bare.split(" ").length;
    const headingShaped =
      !/\d|[.!?]$/.test(bare) && (line.endsWith(":") ? words <= 8 : words <= 5 || (words <= 10 && /\(/.test(bare)));
    if (headingShaped) {
      const label = classifyLabel(bare);
      if (label && findSkillMentions(bare).length === 0) {
        setMode(label, bare);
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
    if (members.length < 1 || (group.length >= 2 && members.length < 2)) continue;
    const key = [...members].sort().join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    one_of.push(members);
    for (const s of members) inGroup.add(s);
  }

  const isRequired = (s: SkillSlug) => requiredSet.has(s) || (dutySet.has(s) && !inGroup.has(s));
  return {
    required: order.filter(isRequired),
    one_of,
    nice: order.filter((s) => niceSet.has(s) && !isRequired(s) && !inGroup.has(s)),
    years: years.length ? Math.min(...years) : null,
  };
}
