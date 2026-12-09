/**
 * Server-side word-budget guard for step 1 and step 2 output (P3-00). The prompts ask for short
 * copy, but the model alone is not trusted: every over-budget field is trimmed at a word boundary
 * (or, for the verdict stance, replaced) before the result is cached, streamed or stored.
 * Pure: no I/O. Works on an already schema-validated object and returns a new one.
 */
import {
  stanceForScore,
  trimWords,
  VERDICT_STANCES,
  WORD_BUDGETS as B,
  wordCount,
  type JobAnalysis,
  type ResumeMatch,
} from "@tlda/shared";

/** Called once per field that had to be changed; `field` is a path like "flags[1].meaning". */
export type OnTrim = (field: string) => void;

const trim = (text: string, max: number, field: string, on?: OnTrim): string => {
  if (wordCount(text) <= max) return text;
  on?.(field);
  return trimWords(text, max);
};

/** Flags worth keeping first when there are more than the cap. */
const SEVERITY_RANK = { high: 0, warn: 1, positive: 2, info: 3 } as const;

export function guardAnalysis(a: JobAnalysis, on?: OnTrim): JobAnalysis {
  // Best flags survive the cap, but the survivors keep the post's reading order.
  let flags = a.flags;
  if (flags.length > B.flagsMax) {
    on?.("flags");
    const keep = new Set(
      flags
        .map((f, i) => ({ i, r: SEVERITY_RANK[f.severity] }))
        .sort((x, y) => x.r - y.r || x.i - y.i)
        .slice(0, B.flagsMax)
        .map((x) => x.i),
    );
    flags = flags.filter((_, i) => keep.has(i));
  }
  // `summary` is dropped from the product (P3-00): never carry it forward, even if the model sends it.
  const { summary: _dropped, ...rest } = a;
  void _dropped;
  return {
    ...rest,
    requirements: a.requirements.map((r, i) => ({
      ...r,
      text: trim(r.text, B.requirementText, `requirements[${i}].text`, on),
    })),
    flags: flags.map((f, i) => ({
      ...f,
      phrase: trim(f.phrase, B.flagPhrase, `flags[${i}].phrase`, on),
      meaning: trim(f.meaning, B.flagMeaning, `flags[${i}].meaning`, on),
    })),
    salary: { ...a.salary, note: trim(a.salary.note, B.salaryNote, "salary.note", on) },
    evergreen: {
      ...a.evergreen,
      phrases: a.evergreen.phrases
        .slice(0, B.evergreenPhrasesMax)
        .map((p, i) => trim(p, B.evergreenPhrase, `evergreen.phrases[${i}]`, on)),
    },
  };
}

/** Leading filler that turns a gap into a sentence instead of a noun phrase ("No Kubernetes" -> "Kubernetes"). */
const GAP_LEAD =
  /^(?:lack of|lacks?|no|not|missing|limited|little|minimal|without|weak|need(?:s)?(?: to learn)?)\s+/i;
const GAP_TAIL = /\s+(?:experience|exposure|background|knowledge)\b.*$/i;

export function guardGap(gap: string): string {
  let g = gap.trim().replace(/[.;:]+$/, "");
  let prev: string;
  do {
    prev = g;
    g = g.replace(GAP_LEAD, "");
  } while (g !== prev);
  // Only drop a trailing "experience" when something is left ("Kubernetes experience in production" -> "Kubernetes").
  const noTail = g.replace(GAP_TAIL, "");
  if (noTail.length > 0) g = noTail;
  g = trimWords(g, B.gap);
  return g.charAt(0).toUpperCase() + g.slice(1);
}

/** A valid verdict starts with one of VERDICT_STANCES and has at most B.verdict words. */
export function guardVerdict(verdict: string, score: number, on?: OnTrim): string {
  const v = verdict.trim().replace(/\s+/g, " ");
  const stance = VERDICT_STANCES.find((s) => v.toLowerCase().startsWith(s.toLowerCase()));
  if (!stance) {
    // No stance (or an invented one): fall back to the score's stance, and keep the model's text out of it.
    on?.("verdict");
    return stanceForScore(score);
  }
  const expected = stanceForScore(score);
  if (stance !== expected) {
    // The stance must agree with the score the UI shows next to it. The reason was written for the
    // wrong stance, so it goes too.
    on?.("verdict");
    return expected;
  }
  const body = `${stance}${v.slice(stance.length)}`;
  return trim(body, B.verdict, "verdict", on);
}

/**
 * `requirementIds` (the analysis ids, in order) aligns the match to the analysis: entries are put
 * in analysis order, unknown ids and duplicates are dropped. An omitted id stays omitted, so the
 * UI shows it as not assessed rather than guessing "no".
 */
export function guardMatch(
  m: ResumeMatch,
  on?: OnTrim,
  requirementIds?: readonly string[],
): ResumeMatch {
  // `verdictDetail` is dropped from the product (P3-00): the client builds the gist from requirements and gaps.
  const { verdictDetail: _dropped, ...rest } = m;
  void _dropped;
  const gaps: string[] = [];
  m.gaps.slice(0, 5).forEach((g, i) => {
    const out = guardGap(g);
    if (out !== g) on?.(`gaps[${i}]`);
    if (out && !gaps.some((x) => x.toLowerCase() === out.toLowerCase())) gaps.push(out);
  });
  return {
    ...rest,
    verdict: guardVerdict(m.verdict, m.score, on),
    requirements: alignRequirements(m.requirements, requirementIds, on).map((r, i) => ({
      ...r,
      evidence:
        r.evidence === null
          ? null
          : trim(r.evidence, B.evidence, `requirements[${i}].evidence`, on),
    })),
    gaps,
  };
}

function alignRequirements(
  reqs: ResumeMatch["requirements"],
  ids: readonly string[] | undefined,
  on?: OnTrim,
): ResumeMatch["requirements"] {
  if (!ids) return reqs;
  const byId = new Map<string, ResumeMatch["requirements"][number]>();
  for (const r of reqs) if (ids.includes(r.id) && !byId.has(r.id)) byId.set(r.id, r);
  const out = ids.flatMap((id) => {
    const r = byId.get(id);
    return r ? [r] : [];
  });
  if (out.length !== reqs.length || out.some((r, i) => r !== reqs[i]))
    on?.("requirements(aligned)");
  return out;
}
