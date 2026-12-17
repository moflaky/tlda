/** Structured pay → SalaryFields, per ATS. Text parsing lives in @tlda/shared (parseSalary). */
import { annualize, parseSalary, type SalaryPeriod } from "@tlda/shared";
import { NO_SALARY, type SalaryFields } from "./types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const cur = (v: unknown): string | null =>
  typeof v === "string" && /^[A-Za-z]{3}$/.test(v) ? v.toUpperCase() : null;

/** Sanity bounds on a yearly figure in minor units: $10,000 to $5,000,000. */
const MIN_YEAR = 1_000_000;
const MAX_YEAR = 500_000_000;

function build(
  minMinor: number | null,
  maxMinor: number | null,
  currency: string | null,
  period: SalaryPeriod,
  source: "structured" | "parsed",
): SalaryFields | null {
  const lo = minMinor ?? maxMinor;
  const hi = maxMinor ?? minMinor;
  if (lo === null || hi === null || !currency) return null;
  const min = annualize(Math.min(lo, hi), period);
  const max = annualize(Math.max(lo, hi), period);
  if (min < MIN_YEAR || max > MAX_YEAR) return null;
  return { min, max, currency, period, source };
}

const major = (v: unknown): number | null => {
  const n = num(v);
  return n === null ? null : Math.round(n * 100);
};

/**
 * Greenhouse `pay_input_ranges`: `{ min_cents, max_cents, currency_type, title, blurb }`. There is no
 * period field; the range title says it ("Mexico Monthly Pay Range"). Several ranges (one per location):
 * the first valid one is used.
 */
export function greenhousePay(ranges: unknown): SalaryFields | null {
  if (!Array.isArray(ranges)) return null;
  for (const r of ranges) {
    if (!isObj(r)) continue;
    const title = typeof r.title === "string" ? r.title : "";
    const period: SalaryPeriod = /\bhour/i.test(title)
      ? "hour"
      : /\bmonth/i.test(title)
        ? "month"
        : "year";
    const s = build(num(r.min_cents), num(r.max_cents), cur(r.currency_type), period, "structured");
    if (s) return s;
  }
  return null;
}

const LEVER_INTERVALS: Record<string, SalaryPeriod> = {
  "per-year-salary": "year",
  "per-hour-wage": "hour",
  "per-month-salary": "month",
};

/** Lever `salaryRange`: `{ min, max, currency, interval }` in major units. */
export function leverPay(range: unknown): SalaryFields | null {
  if (!isObj(range)) return null;
  const period = typeof range.interval === "string" ? LEVER_INTERVALS[range.interval] : undefined;
  if (!period) return null; // weekly, daily and one-time figures are not read
  return build(major(range.min), major(range.max), cur(range.currency), period, "structured");
}

const ASHBY_INTERVALS: Record<string, SalaryPeriod> = {
  "1 YEAR": "year",
  "1 MONTH": "month",
  "1 HOUR": "hour",
};

/** Ashby `compensation.summaryComponents` (or the first tier's components): the `Salary` component. */
export function ashbyPay(compensation: unknown): SalaryFields | null {
  if (!isObj(compensation)) return null;
  const tiers = Array.isArray(compensation.compensationTiers) ? compensation.compensationTiers : [];
  const tier0 = isObj(tiers[0]) ? tiers[0] : {};
  const lists = [compensation.summaryComponents, tier0.components];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const c of list) {
      if (!isObj(c) || c.compensationType !== "Salary") continue;
      const period = typeof c.interval === "string" ? ASHBY_INTERVALS[c.interval] : undefined;
      if (!period) continue;
      const s = build(
        major(c.minValue),
        major(c.maxValue),
        cur(c.currencyCode),
        period,
        "structured",
      );
      if (s) return s;
    }
  }
  return null;
}

/** The text pay is read from: the description, plus Lever's currency sections converted only now. */
export function payText(job: { salaryText: string | null; salaryHtml?: string[] }): string | null {
  const html = job.salaryHtml?.length ? job.salaryHtml.map(htmlToText).join("\n") : "";
  const all = [job.salaryText, html].filter(Boolean).join("\n");
  return all || null;
}

/** Characters a posting's pay text costs to read, counted before converting anything. */
export const payTextSize = (job: { salaryText: string | null; salaryHtml?: string[] }): number =>
  (job.salaryText?.length ?? 0) + (job.salaryHtml ?? []).reduce((n, h) => n + h.length, 0);

/** Rules-based fallback over description text (read in memory, never stored). */
export function textPay(text: string | null): SalaryFields {
  if (!text) return NO_SALARY;
  const p = parseSalary(text);
  return p
    ? { min: p.min, max: p.max, currency: p.currency, period: p.period, source: "parsed" }
    : NO_SALARY;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  euro: "€",
  pound: "£",
  ndash: "–",
  mdash: "—",
};
const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code =
        e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

/** Greenhouse `content` is HTML, entity-escaped once more. Returns plain text. */
export function htmlToText(html: string): string {
  return decode(
    decode(html)
      .replace(/<(?:br|\/p|\/li|\/h\d|\/div)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/\n\s*/g, "\n")
    .trim();
}
