import { trimWords, WORD_BUDGETS } from "./budgets";
import { CROWD, GHOST_LEVELS, GHOST_POINTS, PAY_TRANSPARENCY_STATES } from "./plans";
import type { CareersCheck, CompanyStats, GhostRisk, GhostSignal, JobAnalysis, JobPageMeta } from "./schemas";

/**
 * Reference implementation of the ghost-risk rules (SPEC §4). Pure and deterministic:
 * the Worker gathers the inputs, this turns them into signals and a level.
 * Every signal must be explainable in one sentence; never call a job "fake".
 */
export interface GhostInputs {
  now: Date;
  meta: JobPageMeta;
  analysis: Pick<JobAnalysis, "job" | "salary" | "evergreen">;
  careers: CareersCheck;
  /** Times tl;da saw this posting's text re-posted under a new URL or posted date (0 if none). */
  repostsSeen: number;
  companyName: string | null;
  companyStats: CompanyStats | null;
}

const DAY = 86_400_000;

export function computeGhostRisk(i: GhostInputs): GhostRisk {
  const signals: GhostSignal[] = [];

  const company = i.companyName ?? "the company";

  // Post age
  if (i.meta.postedAt) {
    const ageDays = Math.floor((i.now.getTime() - new Date(i.meta.postedAt).getTime()) / DAY);
    if (ageDays < 7) {
      signals.push({ key: "posted_recently", points: GHOST_POINTS.posted_recently, detail: `Posted ${Math.max(ageDays, 0)} day${ageDays === 1 ? "" : "s"} ago` });
    } else if (ageDays > 30) {
      const pts = ageDays > 60 ? GHOST_POINTS.posted_long_ago * 2 : GHOST_POINTS.posted_long_ago;
      signals.push({ key: "posted_long_ago", points: pts, detail: `Posted ${ageDays} days ago` });
    }
  }

  // Reposts
  if (i.meta.repostedLabel) {
    signals.push({ key: "reposted_label", points: GHOST_POINTS.reposted_label, detail: "Marked as reposted on this site" });
  }
  if (i.repostsSeen > 0) {
    const n = Math.min(i.repostsSeen, 2);
    signals.push({
      key: "reposted_seen",
      points: GHOST_POINTS.reposted_seen * n,
      detail: `tl;da has seen this exact post re-listed ${i.repostsSeen} time${i.repostsSeen === 1 ? "" : "s"}`,
    });
  }

  // Company careers page
  switch (i.careers.status) {
    case "found_open":
      signals.push({ key: "on_company_board", points: GHOST_POINTS.on_company_board, detail: `Live on ${company}'s own careers page` });
      if (i.careers.firstSeenOpenAt) {
        const openDays = Math.floor((i.now.getTime() - new Date(i.careers.firstSeenOpenAt).getTime()) / DAY);
        if (openDays > 90) {
          signals.push({ key: "long_open", points: GHOST_POINTS.long_open, detail: `Open on ${company}'s careers page for ${openDays} days` });
        }
      }
      break;
    case "not_found":
      signals.push({ key: "not_on_company_board", points: GHOST_POINTS.not_on_company_board, detail: `Not listed on ${company}'s own careers page` });
      break;
    case "closed":
      signals.push({ key: "closed_on_company_board", points: GHOST_POINTS.closed_on_company_board, detail: `Removed from ${company}'s careers page${i.careers.closedAt ? ` on ${i.careers.closedAt.slice(0, 10)}` : ""}` });
      break;
    case "no_board":
    case "pending":
      break;
  }

  // Pay transparency
  const st = i.analysis.job.usState;
  if (st) {
    if (!i.analysis.salary.listed && (PAY_TRANSPARENCY_STATES as readonly string[]).includes(st)) {
      signals.push({ key: "missing_required_salary", points: GHOST_POINTS.missing_required_salary, detail: `No pay range, which ${st} usually requires` });
    }
  }

  // Evergreen language (from step 1)
  if (i.analysis.evergreen.detected) {
    const quote = i.analysis.evergreen.phrases[0];
    signals.push({ key: "evergreen_language", points: GHOST_POINTS.evergreen_language, detail: quote ? `Talent-pool wording: “${quote}”` : "Talent-pool wording, no concrete team or start" });
  }

  // Crowd
  const cs = i.companyStats;
  if (cs && !cs.belowThreshold && !cs.locked && cs.responseRate !== null && cs.applied >= CROWD.minReports * 4 && cs.responseRate < 0.1) {
    signals.push({ key: "low_company_response", points: GHOST_POINTS.low_company_response, detail: `${company} replied to ${Math.round(cs.responseRate * 100)}% of tl;da applicants` });
  }

  // P3-00: reasons are scanned, not read. Keep every detail within the word budget.
  for (const sig of signals) sig.detail = trimWords(sig.detail, WORD_BUDGETS.ghostDetail);

  const points = signals.reduce((s, x) => s + x.points, 0);
  // "Strong" evidence = we know the post's age, saw reposts, or got a careers-page answer.
  const strong =
    (i.meta.postedAt ? 1 : 0) +
    (i.meta.repostedLabel || i.repostsSeen > 0 ? 1 : 0) +
    (["found_open", "not_found", "closed"].includes(i.careers.status) ? 1 : 0);
  const level =
    strong === 0 && points < GHOST_LEVELS.medium
      ? "unknown" // nothing concrete either way: say so instead of guessing "low"
      : points >= GHOST_LEVELS.high
        ? "high"
        : points >= GHOST_LEVELS.medium
          ? "medium"
          : "low";

  return { level, points, signals, careers: i.careers, computedAt: i.now.toISOString() };
}
