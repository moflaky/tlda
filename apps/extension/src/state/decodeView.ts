import type {
  ApplicationStatus,
  CompanyStats,
  DecodeEvent,
  DecodeResult,
  GhostRisk,
  JobAnalysis,
  JobInput,
  ResumeMatch,
} from "@tlda/shared";
import { DECODE_STEP_LABELS, type Step } from "../ui";

/** Everything the results screen shows, filled in section by section as SSE events arrive. */
export interface DecodeView {
  id: string | null;
  jobUrl: string | null;
  /** Fallbacks for the header until the `job` section arrives. */
  title: string;
  company: string | null;
  cached: { analysis: boolean; match: boolean } | null;
  job: JobAnalysis["job"] | null;
  summary: JobAnalysis["summary"] | null;
  requirements: JobAnalysis["requirements"] | null;
  flags: JobAnalysis["flags"] | null;
  salary: JobAnalysis["salary"] | null;
  ghost: GhostRisk | null;
  company_stats: CompanyStats | null;
  match: ResumeMatch | null;
  hasResume: boolean;
  /** `done` event seen (or loaded from GET /decodes/:id). */
  done: boolean;
  status: ApplicationStatus;
  statusUpdatedAt: string | null;
  /** The read-only /demo decode. */
  example: boolean;
}

export function emptyView(
  job: Pick<JobInput, "title" | "company" | "url"> | null,
  hasResume: boolean,
): DecodeView {
  return {
    id: null,
    jobUrl: job?.url ?? null,
    title: job?.title ?? "",
    company: job?.company ?? null,
    cached: null,
    job: null,
    summary: null,
    requirements: null,
    flags: null,
    salary: null,
    ghost: null,
    company_stats: null,
    match: null,
    hasResume,
    done: false,
    status: "saved",
    statusUpdatedAt: null,
    example: false,
  };
}

/** Folds one SSE event into the view. `error` events are handled by the store, not here. */
export function applyDecodeEvent(view: DecodeView, ev: DecodeEvent): DecodeView {
  switch (ev.event) {
    case "meta":
      return { ...view, id: ev.data.decodeId, cached: ev.data.cached };
    case "done":
      return { ...view, done: true };
    case "error":
      return view;
    case "section": {
      const s = ev.data;
      switch (s.key) {
        case "job":
          return { ...view, job: s.data };
        case "summary":
          return { ...view, summary: s.data };
        case "requirements":
          return { ...view, requirements: s.data };
        case "flags":
          return { ...view, flags: s.data };
        case "salary":
          return { ...view, salary: s.data };
        // The server may send ghost twice (pending, then final): the later one replaces the first.
        case "ghost":
          return { ...view, ghost: s.data };
        case "company":
          return { ...view, company_stats: s.data };
        case "match":
          return { ...view, match: s.data };
      }
    }
  }
}

/** A finished decode from GET /decodes/:id or /demo. */
export function viewFromResult(
  r: DecodeResult,
  opts: { hasResume?: boolean; example?: boolean } = {},
): DecodeView {
  return {
    id: r.id,
    jobUrl: r.jobUrl,
    title: r.analysis.job.title,
    company: r.analysis.job.company,
    cached: { analysis: r.cached.analysis, match: r.cached.match },
    job: r.analysis.job,
    summary: r.analysis.summary,
    requirements: r.analysis.requirements,
    flags: r.analysis.flags,
    salary: r.analysis.salary,
    ghost: r.ghost,
    company_stats: r.companyStats,
    match: r.match,
    hasResume: opts.hasResume ?? r.match !== null,
    done: true,
    status: r.status,
    statusUpdatedAt: null,
    example: opts.example ?? false,
  };
}

/** True while the careers check is still running (ghost card shows its spinner row). */
export const ghostPending = (v: DecodeView) => v.ghost?.careers.status === "pending";

/**
 * Progress list for screen 5, driven by which sections have arrived. Without a resume the
 * "Checking against your resume" step is left out.
 */
export function stepsFor(view: DecodeView): Step[] {
  const [pulled, careers, musts, resume, flags] = DECODE_STEP_LABELS;
  const finished = view.done;
  const rows: Array<[label: string, done: boolean]> = [
    [pulled, finished || view.id !== null],
    [careers, finished || (view.ghost !== null && !ghostPending(view))],
    [musts, finished || view.requirements !== null],
  ];
  if (view.hasResume) rows.push([resume, finished || view.match !== null]);
  rows.push([flags, finished || view.flags !== null]);
  let activeSet = false;
  return rows.map(([label, done]) => {
    if (done) return { label, state: "done" as const };
    if (!activeSet) {
      activeSet = true;
      return { label, state: "active" as const };
    }
    return { label, state: "pending" as const };
  });
}
