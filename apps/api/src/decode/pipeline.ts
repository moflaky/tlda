/**
 * The decode pipeline (SPEC §3). Runs INSIDE guardedModelCall's callback and reaches the model
 * only through `call`. Never logs or persists job text, prompts or resume text.
 *
 * Quota rule: chargeQuota = at least one real (non-cached) model call succeeded. A full cache
 * hit (same user, job and resume) is free and uncharged; a second user on a cached job who sends
 * a resume still makes a real match call, so that decode IS charged.
 */
import {
  CAREERS_CHECK,
  computeGhostRisk,
  JobAnalysisSchema,
  PLANS,
  type CareersCheck,
  type CompanyStats,
  type DecodeEvent,
  type DecodeRequest,
  type GhostRisk,
  type JobAnalysis,
  type ModelTier,
  type Plan,
  type ResumeMatch,
} from "@tlda/shared";
import type { Env, UserRow } from "../env";
import type { GatedCall } from "../gate";
import { careersCheck, type Fetcher } from "../careers";
import { countReposts, normalizeCompany, rememberJob } from "../jobs";
import { now, nowIso } from "../lib/clock";
import { guardAnalysis, guardMatch } from "../prompts/budgets";
import { ANALYZE_JOB_SYSTEM, buildAnalyzeJobUser } from "../prompts/analyzeJob";
import { buildMatchResumeUser, MATCH_RESUME_SYSTEM, matchSchemaFor } from "../prompts/matchResume";
import { getCompanyStats } from "../stats/companyStats";
import {
  enforceHistoryCap,
  getCachedAnalysis,
  getCachedMatch,
  insertDecode,
  putCachedAnalysis,
  touchCachedAnalysis,
} from "./store";

/** Time the careers check may keep running after the inline wait gave up (the late result is streamed or left to the cron). */
export const CAREERS_BACKGROUND_BUDGET_MS = 8_000;

export interface PipelineDeps {
  /** Injectable ATS fetch (tests). */
  careersFetch?: Fetcher;
  /** Overrides CAREERS_CHECK.inlineTimeoutMs (tests). */
  careersInlineMs?: number;
}

export interface PipelineInput {
  env: Env;
  user: UserRow;
  plan: Plan;
  req: DecodeRequest;
  jobHash: string;
  decodeId: string;
  deps: PipelineDeps;
}

export interface PipelineOutput {
  decodeId: string;
  /** Work that may outlive the response (late careers check). The route hands it to waitUntil. */
  background: Promise<unknown>;
}

const noop = () => {};

function pendingCareers(): CareersCheck {
  return {
    status: "pending",
    provider: null,
    boardUrl: null,
    matchedUrl: null,
    firstSeenOpenAt: null,
    closedAt: null,
    checkedAt: nowIso(),
  };
}

type Deadline<T> = { timedOut: false; value: T } | { timedOut: true };

function withDeadline<T>(p: Promise<T>, ms: number): Promise<Deadline<T>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve({ timedOut: true }), ms);
    p.then(
      (value) => {
        clearTimeout(timer);
        resolve({ timedOut: false, value });
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

export async function runDecodePipeline(
  call: GatedCall,
  emit: (e: DecodeEvent) => void,
  input: PipelineInput,
): Promise<{ result: PipelineOutput; chargeQuota: boolean }> {
  const { env, user, plan, req, jobHash, decodeId, deps } = input;
  const { job, resume } = req;
  const db = env.DB;
  const tier: ModelTier = PLANS[plan].matchModel;
  const matchModel = tier === "premium" ? env.MODEL_PREMIUM : env.MODEL_CHEAP;
  const companyKey = normalizeCompany(job.company ?? "");
  let realCalls = 0;
  let costMicros = 0;

  // Job memory first: repost counting must see this decode's own sighting.
  await rememberJob(db, job);

  // Cache lookups happen before `meta`, so the event can say what is cached.
  const cachedAnalysis = await getCachedAnalysis(db, jobHash, now());
  // A cached match is only valid next to the analysis it was built on (ids must line up).
  const cachedMatch =
    resume && cachedAnalysis
      ? await getCachedMatch(db, { userId: user.id, jobHash, resumeHash: resume.hash, tier })
      : null;

  const modelAnalysis = cachedAnalysis?.model ?? env.MODEL_CHEAP;
  const modelMatchName = resume ? (cachedMatch?.model ?? matchModel) : null;
  emit({
    event: "meta",
    data: {
      decodeId,
      cached: { analysis: cachedAnalysis !== null, match: cachedMatch !== null },
      models: { analysis: modelAnalysis, match: modelMatchName },
    },
  });

  // Careers check starts now and runs in the background; DB-only lookups too.
  const careersP = careersCheck(env, job, {
    timeoutMs: CAREERS_BACKGROUND_BUDGET_MS,
    ...(deps.careersFetch ? { fetch: deps.careersFetch } : {}),
  }).catch(pendingCareers);
  const repostsP = countReposts(db, jobHash);
  const statsP: Promise<CompanyStats | null> = companyKey
    ? getCompanyStats(db, {
        companyKey,
        companyName: job.company ?? companyKey,
        viewer: { id: user.id, plan },
        at: now(),
      })
    : Promise.resolve(null);
  const inlineMs = deps.careersInlineMs ?? CAREERS_CHECK.inlineTimeoutMs;
  const cappedCareersP = withDeadline(careersP, inlineMs);
  for (const p of [careersP, repostsP, statsP, cappedCareersP]) p.catch(noop);

  // Step 1: analysis.
  let analysis: JobAnalysis;
  if (cachedAnalysis) {
    call.cacheHit();
    analysis = cachedAnalysis.analysis;
    await touchCachedAnalysis(db, jobHash);
  } else {
    const r = await call.model({
      kind: "analyze_job",
      model: env.MODEL_CHEAP,
      system: ANALYZE_JOB_SYSTEM,
      user: buildAnalyzeJobUser(job),
      schema: JobAnalysisSchema,
    });
    realCalls++;
    costMicros += r.costMicros;
    analysis = guardAnalysis(r.data);
    await putCachedAnalysis(db, {
      hash: jobHash,
      job,
      analysis,
      model: r.model,
      costMicros: r.costMicros,
      at: now(),
    });
  }
  if (analysis.job.usState) {
    await db
      .prepare("UPDATE jobs SET us_state = ? WHERE job_hash = ?")
      .bind(analysis.job.usState, jobHash)
      .run();
  }
  const section = <K extends Extract<DecodeEvent, { event: "section" }>["data"]["key"]>(
    key: K,
    data: Extract<Extract<DecodeEvent, { event: "section" }>["data"], { key: K }>["data"],
  ) => emit({ event: "section", data: { key, data } } as DecodeEvent);
  section("job", analysis.job);
  // Legacy: decodes cached before P3-00 still carry a summary. New analyses have none.
  if (analysis.summary) section("summary", analysis.summary);
  section("requirements", analysis.requirements);
  section("flags", analysis.flags);
  section("salary", analysis.salary);

  // Step 2: resume match, started now so it overlaps the careers wait.
  let matchP: Promise<{ match: ResumeMatch; model: string; cached: boolean }> | null = null;
  if (resume) {
    matchP = (async () => {
      if (cachedMatch) {
        call.cacheHit();
        return { match: cachedMatch.match, model: cachedMatch.model, cached: true };
      }
      const r = await call.model({
        kind: "match_resume",
        model: matchModel,
        system: MATCH_RESUME_SYSTEM,
        user: buildMatchResumeUser({
          requirements: analysis.requirements,
          seniority: analysis.job.seniority,
          resumeText: resume.text,
        }),
        schema: matchSchemaFor(analysis.requirements.map((x) => x.id)),
      });
      realCalls++;
      costMicros += r.costMicros;
      return {
        match: guardMatch(
          r.data,
          undefined,
          analysis.requirements.map((x) => x.id),
        ),
        model: r.model,
        cached: false,
      };
    })();
    matchP.catch(noop);
  }

  // Ghost + company: rules only. Any input that failed degrades to "no evidence".
  const [repostsR, statsR, careersR] = await Promise.allSettled([repostsP, statsP, cappedCareersP]);
  const repostsSeen = repostsR.status === "fulfilled" ? repostsR.value : 0;
  const stats = statsR.status === "fulfilled" ? statsR.value : null;
  const careers0: CareersCheck =
    careersR.status === "fulfilled" && !careersR.value.timedOut
      ? careersR.value.value
      : pendingCareers();
  const careersTimedOut = careersR.status === "fulfilled" && careersR.value.timedOut;

  const companyName = job.company ?? analysis.job.company ?? null;
  const ghostFor = (careers: CareersCheck): GhostRisk =>
    computeGhostRisk({
      now: now(),
      meta: job.meta,
      analysis,
      careers,
      repostsSeen,
      companyName,
      companyStats: stats,
    });
  let ghost = ghostFor(careers0);
  section("ghost", ghost);
  if (stats) section("company", stats);

  // Careers didn't make the inline budget: if it lands before step 2 finishes, send the final ghost.
  if (careersTimedOut && matchP) {
    const first = await Promise.race([
      careersP.then((c) => ({ careers: c })),
      matchP.then(noop, noop).then(() => null),
    ]);
    if (first && first.careers.status !== "pending") {
      ghost = ghostFor(first.careers);
      section("ghost", ghost);
    }
  }

  let match: { match: ResumeMatch; model: string; cached: boolean } | null = null;
  if (matchP) {
    match = await matchP;
    section("match", match.match);
  }

  await insertDecode(db, {
    id: decodeId,
    userId: user.id,
    plan,
    jobHash,
    companyKey,
    job,
    analysis,
    ghost,
    resumeHash: resume?.hash ?? null,
    match: match?.match ?? null,
    matchTier: match ? tier : null,
    modelAnalysis,
    modelMatch: match?.model ?? null,
    costMicros,
    at: now(),
  });
  await enforceHistoryCap(db, user.id, plan, decodeId);

  return {
    result: { decodeId, background: careersP },
    chargeQuota: realCalls > 0,
  };
}
