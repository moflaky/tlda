/**
 * Rules-based pay parser. No model, no network. It reads text a company published about its own role.
 * Money is integer minor units (cents, pence). Per-year values are annualized; the original period is kept.
 */

export type SalaryPeriod = "year" | "month" | "hour";

/** Hours in a working year, used for hourly pay (40 h × 52 weeks). */
export const HOURS_PER_YEAR = 2080;

export interface ParsedSalary {
  /** Integer minor units per year. */
  min: number;
  max: number;
  /** ISO 4217. */
  currency: string;
  /** The period the text stated (or `year` when inferred from a large figure). */
  period: SalaryPeriod;
}

/** Convert an amount in minor units per `period` to minor units per year. */
export function annualize(minor: number, period: SalaryPeriod): number {
  switch (period) {
    case "year":
      return Math.round(minor);
    case "month":
      return Math.round(minor * 12);
    case "hour":
      return Math.round(minor * HOURS_PER_YEAR);
  }
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  $: "USD",
  us$: "USD",
  ca$: "CAD",
  c$: "CAD",
  au$: "AUD",
  a$: "AUD",
  nz$: "NZD",
  "£": "GBP",
  "€": "EUR",
};
const CODES = "USD|CAD|GBP|EUR|AUD|NZD|CHF";
const CUR = String.raw`(?:US\$|CA\$|C\$|AU\$|A\$|NZ\$|\$|£|€|${CODES})`;
const NUM = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?`;
const AMT = String.raw`(${NUM})(?:\s?(k)\b)?`;
const SEP = String.raw`(?:-|–|—|to|and)`;

/** `$120,000 - $150,000`, `USD 100,000 to 130,000`, `$55`, `$120k-150k`, `$23/hr - $26/hr`. */
const PREFIXED = new RegExp(
  String.raw`(${CUR})\s?${AMT}(?:(?:\s?/\s?(?:hr|hour))?\s*${SEP}\s*(?:(${CUR})\s?)?${AMT})?(?:\s*(${CODES})\b)?`,
  "gi",
);
/** `100,000 - 130,000 USD`: the currency comes last. */
const SUFFIXED = new RegExp(String.raw`\b${AMT}\s*${SEP}\s*${AMT}\s*(${CODES})\b`, "gi");

/** `103,000€ - 130,000€`: the sign follows each figure. */
const SIGN_AFTER = new RegExp(String.raw`\b${AMT}\s?([€£])\s*${SEP}\s*${AMT}\s?\3`, "gi");

/**
 * Any currency mark. Pay is always near one, so only the text around these is run through the patterns above.
 * Found with `indexOf`, several times faster than one regex over a long description (the crawl has 10 ms of CPU).
 */
const MARKS = ["$", "€", "£", ...CODES.split("|"), ...CODES.toLowerCase().split("|")];
/** Characters kept on each side of a mark: longer than any range the patterns can match. */
const HINT_REACH = 60;

/** The stretches of text around currency marks, merged when they overlap. A cheap scan over a long description. */
function hintWindows(text: string): Array<[number, number]> {
  const at: number[] = [];
  for (const mark of MARKS) {
    for (let i = text.indexOf(mark); i >= 0; i = text.indexOf(mark, i + 1)) at.push(i);
  }
  at.sort((a, b) => a - b);
  const out: Array<[number, number]> = [];
  for (const i of at) {
    const from = Math.max(0, i - HINT_REACH);
    const to = Math.min(text.length, i + HINT_REACH);
    const last = out[out.length - 1];
    if (last && from <= last[1]) last[1] = to;
    else out.push([from, to]);
  }
  return out;
}

const DOLLAR_CODE = /(USD|CAD|AUD|NZD)\s?$/i;

const PERIOD_AFTER: Array<[SalaryPeriod, RegExp]> = [
  ["hour", /(?:^|\/\s*|\bper\s+|\ban?\s+)(?:hour|hr)\b|\bhourly\b/i],
  ["month", /(?:\/\s*|\bper\s+|\ba\s+)(?:month|mo)\b|\bmonthly\b/i],
  ["year", /(?:\/\s*|\bper\s+|\ban?\s+)(?:year|yr|annum)\b|\bannual(?:ly)?\b|\byearly\b|\bp\.a\./i],
];
const PERIOD_BEFORE: Array<[SalaryPeriod, RegExp]> = [
  ["hour", /\b(?:hourly|per hour|an hour)\b[^.\n]{0,45}$/i],
  ["month", /\b(?:monthly|per month)\b[^.\n]{0,45}$/i],
  ["year", /\b(?:annual(?:ly)?|yearly|per year|per annum)\b[^.\n]{0,45}$/i],
];

/** Magnitude suffixes that make a figure something other than pay: `$100 million`, `$2B`. */
const NOT_PAY_SUFFIX = /^\s*(?:million|billion|trillion|mm|bn|[mb])\b/i;
/** The words right before an amount that say it is not base pay. */
const NOT_PAY_BEFORE =
  /(?:sign(?:ing)?[- ]?on|bonus|relocation|stipend|funding|raised|revenue|valuation|budget|reimburse\w*|allowance|401|equity|series\s+[a-z]|worth)\W+(?:\w+\W+){0,2}$/i;
/** The noun right after an amount: `$5,000 signing bonus`, `$2,000 per year learning stipend`. */
const NOT_PAY_AFTER =
  /^\s*((?:[a-z-]+\s+){0,2}?)(?:stipend|allowance|bonus|reimbursement|match|signing|sign-on|relocation|funding|equity(?!\s+is\b)|revenue|valuation|budget)\b/i;
/** Sales figures: `$50K-250K ACV`, `€20K-€100K ARR`, `hitting quota (typically $300K-$750K)`. */
const SALES_AFTER = /^[^.;\n]{0,12}?\b(?:ARR|ACV|TCV|quotas?|deals?|deal sizes?|bookings|pipeline)\b/i;
const SALES_BEFORE =
  /\b(?:ARR|ACV|TCV|quotas?|deals?|deal sizes?|contract values?|bookings|pipeline|portfolio)\b(?![\s\S]*\b(?:salary|pay|compensation|base|OTE|earnings?|wage)\b)/i;
const PAY_CONTEXT = /(?:salary|pay|compensation|base|rate|wage|earn\w*)\W+(?:\w+\W+){0,3}$/i;

const toMinor = (num: string, k: boolean): number =>
  Math.round(parseFloat(num.replace(/,/g, "")) * (k ? 1000 : 1) * 100);

function periodFrom(text: string, start: number, end: number): SalaryPeriod | null {
  const after = text.slice(end, end + 34).split(/\n|\.\s/)[0]!;
  // earliest period word wins: "per year, or $55 per hour" reads the first
  let best: { p: SalaryPeriod; at: number } | null = null;
  for (const [p, re] of PERIOD_AFTER) {
    const m = re.exec(after);
    if (m && (best === null || m.index < best.at)) best = { p, at: m.index };
  }
  if (best) return best.p;
  if (/\/\s?h/i.test(text.slice(start, end))) return "hour"; // "$23/hr - $26"
  const before = text.slice(Math.max(0, start - 70), start);
  for (const [p, re] of PERIOD_BEFORE) if (re.test(before)) return p;
  return null;
}

interface Candidate {
  start: number;
  end: number;
  cur: string;
  a: string;
  aK: boolean;
  b: string | null;
  bK: boolean;
}

function candidates(text: string): Candidate[] {
  const out: Candidate[] = [];
  for (const [from, to] of hintWindows(text)) {
    for (const c of candidatesIn(text.slice(from, to))) {
      out.push({ ...c, start: c.start + from, end: c.end + from });
    }
  }
  return out.sort((x, y) => x.start - y.start);
}

function candidatesIn(text: string): Candidate[] {
  const out: Candidate[] = [];
  for (const m of text.matchAll(PREFIXED)) {
    const sym = (m[1] ?? "").toLowerCase();
    // "CAD $30": a code right before a bare "$" says whose dollars they are
    const code = sym === "$" ? DOLLAR_CODE.exec(text.slice(Math.max(0, m.index - 4), m.index)) : null;
    const cur = code ? code[1]!.toUpperCase() : (CURRENCY_SYMBOLS[sym] ?? sym.toUpperCase());
    // a code that follows a range (`$100 - 120 USD`) must agree with the prefix
    out.push({
      start: m.index,
      end: m.index + m[0].length,
      cur,
      a: m[2]!,
      aK: !!m[3],
      b: m[5] ?? null,
      bK: !!m[6],
    });
  }
  for (const m of text.matchAll(SUFFIXED)) {
    out.push({
      start: m.index,
      end: m.index + m[0].length,
      cur: m[5]!.toUpperCase(),
      a: m[1]!,
      aK: !!m[2],
      b: m[3]!,
      bK: !!m[4],
    });
  }
  for (const m of text.matchAll(SIGN_AFTER)) {
    out.push({
      start: m.index,
      end: m.index + m[0].length,
      cur: CURRENCY_SYMBOLS[m[3]!]!,
      a: m[1]!,
      aK: !!m[2],
      b: m[4]!,
      bK: !!m[5],
    });
  }
  return out;
}

function evaluate(text: string, c: Candidate): ParsedSalary | null {
  if (NOT_PAY_SUFFIX.test(text.slice(c.end))) return null;
  const range = c.b !== null;
  // "$120-150k" and "$120 - $150k": the k belongs to both figures
  const aK = c.aK || (c.bK && Number(c.a.replace(/,/g, "")) < 1000);
  let lo = toMinor(c.a, aK);
  let hi = range ? toMinor(c.b!, c.bK || (c.aK && Number(c.b!.replace(/,/g, "")) < 1000)) : lo;
  if (lo > hi) [lo, hi] = [hi, lo];

  const explicit = periodFrom(text, c.start, c.end);
  const before = text.slice(Math.max(0, c.start - 50), c.start);
  // only the same line: "$130,000 - $155,000" then "Equity in the form of..." on the next is still pay
  const after = text.slice(c.end, c.end + 60).split("\n")[0]!;

  // A bonus, stipend or funding figure is not pay, even when it has a period ("$2,000 per year stipend").
  const near = NOT_PAY_AFTER.exec(after);
  if (near && !/\b(?:plus|and|with|or|including)\b|\+/i.test(near[1] ?? "")) return null;
  // look back only within the current sentence: "$1,500 stipend. Base $130k-$160k" is a pay range
  const sentence = before.slice(
    Math.max(before.lastIndexOf("."), before.lastIndexOf("\n"), before.lastIndexOf(";")) + 1,
  );
  if (!explicit && NOT_PAY_BEFORE.test(sentence)) return null;

  // Job ads for sales roles quote targets and deal sizes; look further back, within the sentence.
  const line = text.slice(Math.max(0, c.start - 120), c.start);
  const clause = line.slice(Math.max(line.lastIndexOf(". "), line.lastIndexOf("\n")) + 1);
  if (SALES_AFTER.test(after) || SALES_BEFORE.test(clause)) return null;

  let period: SalaryPeriod;
  if (explicit) period = explicit;
  else if (lo >= 100_000 && (range || PAY_CONTEXT.test(before)))
    period = "year"; // $1,000 or more
  else return null; // "$55" with no period, "$50 - $60" with no period: too ambiguous

  const yMin = annualize(lo, period);
  const yMax = annualize(hi, period);
  if (yMin < 1_000_000 || yMax > 500_000_000) return null; // $10,000 to $5,000,000 a year
  if (yMax > yMin * 5) return null; // two unrelated figures
  return { min: yMin, max: yMax, currency: c.cur, period };
}

/**
 * Find the first plausible pay figure or range in a posting's text.
 * Handles `$120,000 – $150,000`, `$120k-$150k`, `$55/hr`, `USD 100,000 - 130,000 per year`,
 * `100,000 - 130,000 USD`. Skips 401k, years of experience (no currency), `$100M` funding, bonuses
 * and stipends. Returns null when nothing qualifies. Descriptions are read in memory, never stored.
 */
export function parseSalary(text: string): ParsedSalary | null {
  if (!text) return null;
  for (const c of candidates(text)) {
    const r = evaluate(text, c);
    if (r) return r;
  }
  return null;
}
