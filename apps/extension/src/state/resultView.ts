import type { GhostRisk, ResumeMatch } from "@tlda/shared";
import { formatSalary, orderSignals } from "../ui";
import { ghostPending, stepsFor, type DecodeView } from "./decodeView";

/**
 * Pure view logic for the scan-first result (P3-00): the verdict strip, one gist line per section
 * and which of those lines can expand. Gists are built from structured data, never from model prose,
 * so `summary` and `verdictDetail` (still present in old stored decodes) are deliberately unused.
 */

export type RowKey = "requirements" | "flags" | "salary" | "company" | "ghost";

/** Below this fit the Pass upsell is hidden and a high ghost risk takes over the screen. */
export const LOW_FIT = 50;

export interface Gist {
  /** Row label, e.g. "Requirements". */
  label: string;
  /** Full gist text; null while the section has not arrived (skeleton). */
  text: string | null;
  /** A substring of `text` drawn in the attention colour. */
  accent?: string;
  /** Plain-coloured emphasis for good news ("5 of 5 met"). */
  positive?: boolean;
  /** Left rule marking a row that needs attention. */
  alert?: boolean;
  /** True when there is something to open. Rows without one are not buttons and have no chevron. */
  expandable: boolean;
}

export const ROW_LABEL: Record<RowKey, string> = {
  requirements: "Requirements",
  flags: "Flags",
  salary: "Salary",
  company: "Company",
  ghost: "Ghost reasons",
};

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/* ───────────── Requirements and the verdict detail ───────────── */

export interface RequirementCounts {
  total: number;
  met: number;
  musts: number;
  mustsMet: number;
  /** First gap: the model's first `gaps` entry, else the first unmet must-have's text. */
  gap: string | null;
}

/** Counts "yes" matches only (a partial match is shown in the pane but not counted as met). */
export function requirementCounts(v: DecodeView): RequirementCounts | null {
  const reqs = v.requirements;
  if (!reqs) return null;
  const matches = v.match?.requirements ?? [];
  const metOf = (id: string): ResumeMatch["requirements"][number]["met"] | undefined =>
    matches.find((m) => m.id === id)?.met;
  const musts = reqs.filter((r) => r.kind === "must");
  const firstUnmet =
    musts.find((r) => metOf(r.id) === "no") ?? reqs.find((r) => metOf(r.id) === "no");
  return {
    total: reqs.length,
    met: reqs.filter((r) => metOf(r.id) === "yes").length,
    musts: musts.length,
    mustsMet: musts.filter((r) => metOf(r.id) === "yes").length,
    gap: v.match?.gaps[0]?.trim() || firstUnmet?.text || null,
  };
}

/**
 * "You meet 4 of 6 musts; Kubernetes is the gap." Built here from requirements and gaps so the
 * model cannot disagree with its own table. Null until the match and the requirements are in.
 */
export function verdictDetail(v: DecodeView): string | null {
  if (!v.match) return null;
  const c = requirementCounts(v);
  if (!c) return null;
  const noun = c.musts > 0 ? "musts" : "requirements";
  const total = c.musts > 0 ? c.musts : c.total;
  const met = c.musts > 0 ? c.mustsMet : c.met;
  if (met === total) return `You meet all ${total} ${noun}.`;
  return c.gap
    ? `You meet ${met} of ${total} ${noun}; ${c.gap} is the gap.`
    : `You meet ${met} of ${total} ${noun}.`;
}

/* ───────────── Fit, ghost and salary cells ───────────── */

export function isLowFit(v: DecodeView): boolean {
  return v.match !== null && v.match.score < LOW_FIT;
}

/** Low fit and high ghost risk together: the ghost row leads and the verdict band turns flag-soft. */
export function isBadCombo(v: DecodeView): boolean {
  return v.ghost?.level === "high" && isLowFit(v);
}

/** The Pass upsell needs a fit score to talk about a gap, and is not shown for a long shot. */
export function showUpsell(v: DecodeView): boolean {
  return !v.example && v.match !== null && v.match.score >= LOW_FIT;
}

export interface SalaryCell {
  /** Big text: the range, or "Not listed". */
  value: string;
  /** Small caption under it. */
  caption: string;
}

/** Null until the salary section arrives. */
export function salaryCell(v: DecodeView): SalaryCell | null {
  const s = v.salary;
  if (!s) return null;
  const hasRange = s.low !== null || s.high !== null;
  if (s.basis === "listed" && hasRange) return { value: formatSalary(s), caption: "Listed" };
  if (s.basis === "inferred" && hasRange) {
    return { value: "Not listed", caption: `Inferred ${formatSalary(s)}` };
  }
  return { value: "Not listed", caption: "No estimate" };
}

export interface GhostCell {
  label: string;
  tone: "match" | "highlight" | "flag" | "outline";
}

const GHOST_CELL: Record<GhostRisk["level"], GhostCell> = {
  low: { label: "Low", tone: "match" },
  medium: { label: "Medium", tone: "highlight" },
  high: { label: "High", tone: "flag" },
  unknown: { label: "Unknown", tone: "outline" },
};

/** Null until the ghost section arrives; "Checking…" while the careers check is still running. */
export function ghostCell(v: DecodeView): GhostCell | null {
  if (!v.ghost) return null;
  if (ghostPending(v)) return { label: "Checking…", tone: "highlight" };
  return GHOST_CELL[v.ghost.level];
}

/* ───────────── Gist rows ───────────── */

function requirementsGist(v: DecodeView): Gist {
  const label = ROW_LABEL.requirements;
  const c = requirementCounts(v);
  if (!c) return { label, text: null, expandable: false };
  // No resume (or no match yet): only what the post asks for, never "met".
  if (!v.match) {
    const must = c.musts > 0 ? ` · ${c.musts} must` : "";
    return { label, text: `${c.total} found${must}`, expandable: true };
  }
  const base = `${c.met} of ${c.total} met`;
  if (c.gap && c.met < c.total) {
    const accent = `gap: ${c.gap}`;
    return { label, text: `${base} · ${accent}`, accent, expandable: true };
  }
  return { label, text: base, positive: c.met === c.total, expandable: true };
}

function flagsGist(v: DecodeView): Gist {
  const label = ROW_LABEL.flags;
  if (!v.flags) return { label, text: null, expandable: false };
  if (v.flags.length === 0)
    return { label, text: "None found. Nice.", positive: true, expandable: false };
  const watch = v.flags.filter((f) => f.severity === "warn" || f.severity === "high").length;
  // Only good news or notes: nothing to look at, so a plain row (no chevron, not a button).
  if (watch === 0) return { label, text: "None to watch", expandable: false };
  const accent = `${watch} to watch`;
  return { label, text: accent, accent, alert: isBadCombo(v), expandable: true };
}

function salaryGist(v: DecodeView): Gist {
  const label = ROW_LABEL.salary;
  const s = v.salary;
  if (!s) return { label, text: null, expandable: false };
  const hasRange = s.low !== null || s.high !== null;
  if (s.basis === "listed" && hasRange) return { label, text: "Listed", expandable: true };
  if (s.basis === "inferred" && hasRange) {
    return { label, text: "Not listed · inferred range", expandable: true };
  }
  // Nothing to open when there is neither a range nor a note.
  return { label, text: "Not listed", expandable: s.note.trim().length > 0 };
}

function companyGist(v: DecodeView): Gist {
  const label = ROW_LABEL.company;
  const st = v.company_stats;
  if (!st) {
    // Still arriving, or this post has no company to look up.
    return v.done
      ? { label, text: "No company listed", expandable: false }
      : { label, text: null, expandable: false };
  }
  if (st.locked) return { label, text: "Share one outcome to unlock", expandable: true };
  if (st.belowThreshold) return { label, text: "Too few reports yet", expandable: true };
  const rate = st.responseRate === null ? null : Math.round(st.responseRate * 100);
  const reports = `${st.applied} ${plural(st.applied, "report", "reports")}`;
  return {
    label,
    text: rate === null ? reports : `${reports} · ${rate}% heard back`,
    expandable: true,
  };
}

function ghostGist(v: DecodeView): Gist {
  const label = ROW_LABEL.ghost;
  const g = v.ghost;
  if (!g) return { label, text: null, expandable: false };
  const alert = g.level === "high";
  if (ghostPending(v)) return { label, text: "Checking careers page…", alert, expandable: true };
  const signals = orderSignals(g.signals);
  const raise = signals.filter((s) => s.points > 0).length;
  const lower = signals.length - raise;
  if (signals.length === 0) {
    return {
      label,
      text: g.level === "unknown" ? "Not enough info" : "No reasons found",
      expandable: false,
    };
  }
  const r = `${raise} ${plural(raise, "raises", "raise")} risk`;
  if (raise > 0 && lower > 0) {
    return {
      label,
      text: `${r} · ${lower} ${plural(lower, "lowers", "lower")} it`,
      accent: r,
      alert,
      expandable: true,
    };
  }
  if (raise > 0) return { label, text: r, accent: r, alert, expandable: true };
  return { label, text: `${lower} lower risk`, expandable: true };
}

const GISTS: Record<RowKey, (v: DecodeView) => Gist> = {
  requirements: requirementsGist,
  flags: flagsGist,
  salary: salaryGist,
  company: companyGist,
  ghost: ghostGist,
};

export function gistFor(key: RowKey, v: DecodeView): Gist {
  return GISTS[key](v);
}

/** Default order; the ghost row leads when a low fit meets a high ghost risk. */
export function rowOrder(v: DecodeView): RowKey[] {
  const order: RowKey[] = ["requirements", "flags", "salary", "company", "ghost"];
  return isBadCombo(v) ? ["ghost", ...order.filter((k) => k !== "ghost")] : order;
}

/* ───────────── Streaming progress ───────────── */

/** Short names for the five steps of `stepsFor`, in the same order. */
const SHORT_STEP = [
  "Reading the post",
  "Checking the careers page",
  "Sorting musts from nices",
  "Checking against your resume",
  "Looking for red flags",
];

export interface Progress {
  /** "Reading the post · 1 of 5" */
  text: string;
  /** 1-based step being worked on. */
  index: number;
  total: number;
}

/** One progress line for the merged streaming state. Without a resume the total is 4. */
export function progressOf(v: DecodeView): Progress {
  const steps = stepsFor(v);
  const total = steps.length;
  const active = steps.findIndex((s) => s.state === "active");
  const index = active === -1 ? total : active + 1;
  // stepsFor drops the resume step when there is no resume; keep the short names aligned.
  const names = v.hasResume ? SHORT_STEP : SHORT_STEP.filter((_, i) => i !== 3);
  return { text: `${names[index - 1]} · ${index} of ${total}`, index, total };
}

/** Summary text for the copy button: header line, fit, ghost and one line per section. */
export function copyText(v: DecodeView): string {
  const company = v.job?.company ?? v.company;
  const lines = [`${v.job?.title ?? v.title}${company ? ` · ${company}` : ""}`];
  if (v.match)
    lines.push(`Fit ${v.match.score}/100: ${v.match.verdict} ${verdictDetail(v) ?? ""}`.trim());
  if (v.ghost) lines.push(`Ghost risk: ${v.ghost.level}`);
  for (const key of rowOrder(v)) {
    const g = gistFor(key, v);
    if (g.text !== null) lines.push(`${g.label}: ${g.text}`);
  }
  return lines.join("\n");
}
