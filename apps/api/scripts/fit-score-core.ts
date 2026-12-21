/** Scoring math for the stack-fit accuracy gate (spec R11). Pure; no file access. */

export type ScoreMode = "full" | "mentions";

export interface Tagged {
  required: string[];
  one_of: string[][];
  nice: string[];
  years: number | null;
}

export interface Counts {
  tp: number;
  fp: number;
  fn: number;
  classRight: number;
  years: { right: number; of: number };
}

export interface Miss {
  file: string;
  kind: "missed" | "extra" | "class" | "years";
  detail: string;
}

/** One class per skill. Strongest wins: required, then one_of, then nice. */
export function classMap(t: Tagged, mode: ScoreMode = "full"): Map<string, string> {
  const m = new Map<string, string>();
  const put = (slug: string, cls: string) => {
    if (!m.has(slug)) m.set(slug, cls);
  };
  const merged = (c: "required" | "nice") => (mode === "mentions" ? "mention" : c);
  for (const s of t.required) put(s, merged("required"));
  for (const g of t.one_of) for (const s of g) put(s, "one_of");
  for (const s of t.nice) put(s, merged("nice"));
  return m;
}

export function emptyCounts(): Counts {
  return { tp: 0, fp: 0, fn: 0, classRight: 0, years: { right: 0, of: 0 } };
}

export function scorePosting(
  file: string,
  truth: Tagged,
  got: Tagged,
  mode: ScoreMode,
  into: Counts,
  misses?: Miss[],
): void {
  const t = classMap(truth, mode);
  const g = classMap(got, mode);
  for (const [slug, cls] of g) {
    const want = t.get(slug);
    if (want === undefined) {
      into.fp++;
      misses?.push({ file, kind: "extra", detail: `${slug} (${cls})` });
    } else {
      into.tp++;
      if (want === cls) into.classRight++;
      else misses?.push({ file, kind: "class", detail: `${slug}: labelled ${want}, got ${cls}` });
    }
  }
  for (const [slug, cls] of t) {
    if (!g.has(slug)) {
      into.fn++;
      misses?.push({ file, kind: "missed", detail: `${slug} (${cls})` });
    }
  }
  if (got.years !== null) {
    into.years.of++;
    if (got.years === truth.years) into.years.right++;
    else
      misses?.push({
        file,
        kind: "years",
        detail: `labelled ${truth.years ?? "none"}, got ${got.years}`,
      });
  }
}

const ratio = (a: number, b: number): number | null => (b === 0 ? null : a / b);

export function summarise(c: Counts) {
  return {
    precision: ratio(c.tp, c.tp + c.fp),
    recall: ratio(c.tp, c.tp + c.fn),
    classAccuracy: ratio(c.classRight, c.tp),
    yearsAccuracy: ratio(c.years.right, c.years.of),
    counts: c,
  };
}

export type Verdict = "go" | "go-mentions-only" | "stop";

export function verdict(full: ReturnType<typeof summarise>, bar = 0.9): Verdict {
  if (full.precision === null || full.recall === null) return "stop";
  if (full.precision < bar || full.recall < bar) return "stop";
  if (full.classAccuracy === null || full.classAccuracy < bar) return "go-mentions-only";
  return "go";
}
