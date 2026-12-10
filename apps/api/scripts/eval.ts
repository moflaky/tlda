/**
 * Prompt eval (P1-12, tailoring added in P2-05).
 * Run: pnpm --filter api eval [--mock | --dry-run | --budget-micros N | --only ID]
 *      pnpm --filter api eval --tailor [--dry | --mock | --budget-micros N | --recorded PATH | --only ID,ID]
 *
 * --tailor evaluates the Pass tailoring prompts (bullets, cover letter, interview questions) with the
 * shipped tailorSystem / buildTailorUser and the shipped guard and anchor code. --dry runs the same
 * checks offline on recorded outputs (test/fixtures/tailor-recorded.json): no key, no cost, no ledger.
 * A real --tailor run refreshes that recorded file; --mock never does unless --recorded is given.
 *
 * Dev tool, outside the request path: it calls the raw model client directly (see the ESLint
 * override for this file). For every saved job post it runs analyze_job on MODEL_CHEAP and
 * match_resume per tier, validates the schemas, applies the PROMPTS.md rules and prints a table.
 *
 * Real-API budget: the lifetime cap (SESSION_CAP_MICROS) is tracked in scripts/.eval-spend.json
 * (gitignored); --budget-micros caps a single run. Before each call the worst case for that call
 * must fit in both remaining budgets, or the run aborts (exit 3).
 *
 * The API key is read from apps/api/.dev.vars at runtime and is never printed or logged.
 * --mock starts a local fake model endpoint (no cost, no key) to debug this script.
 *
 * Exit codes: 0 all rules pass, 1 a rule failed, 2 setup error, 3 budget abort.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  costMicros,
  JobAnalysisSchema,
  MAX_OUTPUT_TOKENS,
  type TokenUsage,
  type JobAnalysis,
  type ResumeMatch,
} from "@tlda/shared";
import { callModel, DEFAULT_MODEL_BASE_URL, type ModelRequest } from "../src/model/client";
import { ANALYZE_JOB_SYSTEM, buildAnalyzeJobUser } from "../src/prompts/analyzeJob";
import {
  buildMatchResumeUser,
  MATCH_RESUME_SYSTEM,
  matchSchemaFor,
} from "../src/prompts/matchResume";
import { guardAnalysis, guardMatch } from "../src/prompts/budgets";
import {
  analysisWordStats,
  checkMatchCopy,
  matchWordStats,
  STAT_BUDGETS,
  type WordStats,
  checkAnalysis,
  checkInjectionScore,
  checkMatch,
  median,
  mustCount,
  worstCaseCallMicros,
  type Check,
} from "../src/prompts/evalRules";
import {
  buildTailorJobs,
  estimateTailor,
  filterTailorJobs,
  preflightRefusal,
  evaluateTailor,
  formatTailorTable,
  loadRecorded,
  mockTailorOutput,
  saveRecorded,
  summarizeTailor,
  type Recorded,
  type TailorRow,
} from "./tailorEval";
import { z } from "zod";
import { cleanCopy, JOB_FIXTURES } from "../test/fixtures/jobs";
import { RESUME_BACKEND, RESUME_FRONTEND } from "../test/fixtures/resumes";
import type { JobFixture } from "../test/fixtures/types";

const SESSION_CAP_MICROS = 1_000_000; // $1.00 for the whole P1-12 card
const DEFAULT_RUN_BUDGET_MICROS = 250_000;
const DEFAULT_TAILOR_BUDGET_MICROS = 150_000;

const here = dirname(fileURLToPath(import.meta.url));
const SPEND_FILE = join(here, ".eval-spend.json");
const DEV_VARS = join(here, "..", ".dev.vars");
const RECORDED_DEFAULT = join(here, "..", "test", "fixtures", "tailor-recorded.json");
const WRANGLER = join(here, "..", "wrangler.toml");

class BudgetAbort extends Error {}

/* ───────────── args, config, spend ledger ───────────── */

function parseArgs(argv: string[]) {
  const a = {
    mock: false,
    dryRun: false,
    budget: DEFAULT_RUN_BUDGET_MICROS,
    only: null as string | null,
    tailor: false,
    dry: false,
    recorded: null as string | null,
    budgetSet: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === "--mock") a.mock = true;
    else if (v === "--dry-run") a.dryRun = true;
    else if (v === "--tailor") a.tailor = true;
    else if (v === "--dry") a.dry = true;
    else if (v === "--recorded") a.recorded = argv[++i] ?? null;
    else if (v === "--budget-micros") {
      a.budget = Number(argv[++i]);
      a.budgetSet = true;
    } else if (v === "--only") a.only = argv[++i] ?? null;
    else if (v === "--") continue;
    else throw new Error(`Unknown argument: ${v}`);
  }
  if (a.dry && !a.tailor) a.dryRun = true; // pre-flight only; --tailor --dry is the offline recorded check
  if (a.tailor && !a.budgetSet) a.budget = DEFAULT_TAILOR_BUDGET_MICROS;
  if (!Number.isInteger(a.budget) || a.budget <= 0)
    throw new Error("--budget-micros must be a positive integer");
  return a;
}

function tomlVar(name: string): string {
  const m = new RegExp(`^${name}\\s*=\\s*"([^"]+)"`, "m").exec(readFileSync(WRANGLER, "utf8"));
  if (!m) throw new Error(`${name} not found in wrangler.toml`);
  return m[1]!;
}

/** Returns the key without ever printing it. */
function readApiKey(): string {
  if (!existsSync(DEV_VARS))
    throw new Error("apps/api/.dev.vars not found (needs ANTHROPIC_API_KEY)");
  const m = /^ANTHROPIC_API_KEY\s*=\s*(.*)$/m.exec(readFileSync(DEV_VARS, "utf8"));
  const key = (m?.[1] ?? "").trim().replace(/^["']|["']$/g, "");
  if (!key || key.endsWith("..."))
    throw new Error("ANTHROPIC_API_KEY in .dev.vars is empty or still the placeholder");
  return key;
}

interface Ledger {
  totalMicros: number;
  runs: { at: string; micros: number; calls: number; note: string }[];
}
const readLedger = (): Ledger =>
  existsSync(SPEND_FILE)
    ? (JSON.parse(readFileSync(SPEND_FILE, "utf8")) as Ledger)
    : { totalMicros: 0, runs: [] };
const writeLedger = (l: Ledger) => writeFileSync(SPEND_FILE, JSON.stringify(l, null, 2) + "\n");

/* ───────────── mock model endpoint (--mock) ───────────── */

function startMock(): Promise<{ url: string; server: Server }> {
  const tok = (s: string) => Math.ceil(s.length / 3.5);
  const num = (s: string) => Number(s.replace(/,/g, ""));
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const parsed = JSON.parse(raw) as {
        system: { text: string }[];
        messages: { content: string }[];
      };
      const body = {
        system: parsed.system.map((b) => b.text).join(" "),
        messages: parsed.messages,
      };
      const user = body.messages[0]!.content;
      let out: unknown;
      if (body.system.startsWith("You help a job seeker")) {
        out = mockTailorOutput(body.system, user);
      } else if (body.system.startsWith("You decode job postings")) {
        const title = /^Title: (.*)$/m.exec(user)?.[1] ?? "Unknown";
        const loc = /^Location: .*, ([A-Z]{2})\b/m.exec(user)?.[1] ?? null;
        const nonJob = /Our Story/.test(title);
        const evergreen = /talent (pool|community)|future opportunities/i.test(user);
        const pay = /\$(\d[\d,]*)\s*(?:to|-)\s*\$?(\d[\d,]*)\s*(USD per year|per hour)?/i.exec(
          user,
        );
        const hourly = pay ? /hour/i.test(pay[3] ?? "") : false;
        const listed = pay && !nonJob;
        out = {
          job: {
            title,
            company: null,
            location: null,
            usState: loc,
            remote: "unknown",
            seniority: "unknown",
          },
          requirements: nonJob
            ? [{ id: "r1", text: "Not a job posting", kind: "nice" }]
            : [
                { id: "r1", text: "5+ years backend", kind: "must" },
                { id: "r2", text: "Message queues", kind: "must" },
                { id: "r3", text: "Terraform", kind: "nice" },
              ],
          flags: [],
          salary:
            listed && pay
              ? {
                  listed: true,
                  low: num(pay[1]!),
                  high: num(pay[2]!),
                  currency: "USD",
                  period: hourly ? "hour" : "year",
                  basis: "listed",
                  note: "Listed.",
                }
              : {
                  listed: false,
                  low: null,
                  high: null,
                  currency: null,
                  period: null,
                  basis: "unknown",
                  note: "Not listed.",
                },
          evergreen: { detected: evergreen, phrases: evergreen ? ["always looking"] : [] },
        };
      } else {
        const reqs = [...user.matchAll(/^(r\d+) \[(must|nice)\]/gm)].map((m) => m[1]!);
        out = {
          score: 70,
          verdict: "Worth applying. Mock reason.",
          requirements: reqs.map((id, i) =>
            i % 2 === 0
              ? { id, met: "yes", evidence: "Mock evidence" }
              : { id, met: "no", evidence: null },
          ),
          gaps: ["Mock gap"],
        };
      }
      const text = JSON.stringify(out);
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          content: [{ type: "text", text }],
          usage: { input_tokens: tok(body.system) + tok(user), output_tokens: tok(text) },
        }),
      );
    });
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as { port: number };
      resolve({ url: `http://127.0.0.1:${addr.port}`, server });
    }),
  );
}

/* ───────────── tailoring: offline and shared reporting ───────────── */

function printTailorChecks(rows: TailorRow[]): number {
  let failures = 0;
  console.log("\nChecks:");
  for (const r of rows)
    for (const c of r.checks) {
      if (c.level === "fail") failures++;
      console.log(`  [${c.level}] ${r.job.id}: ${c.message}`);
    }
  if (failures === 0) console.log("  (no failures)");
  return failures;
}

/** --tailor --dry: checks only, on recorded outputs. No key, no network, no ledger. */
function runTailorDry(path: string): number {
  const recs = new Map(loadRecorded(path).map((r) => [r.id, r]));
  const rows = buildTailorJobs().map((j) => evaluateTailor(j, recs.get(j.id) ?? null));
  console.log(formatTailorTable(rows) + "\n");
  for (const l of summarizeTailor(rows)) console.log(l);
  const failures = printTailorChecks(rows);
  console.log(
    failures ? `\nFAIL: ${failures} rule failure(s)` : "\nPASS: all rules satisfied (offline)",
  );
  return failures ? 1 : 0;
}

/* ───────────── run ───────────── */

interface CallLog {
  label: string;
  model: string;
  inTok: number; // all input: uncached + cache read + cache write
  readTok: number;
  writeTok: number;
  outTok: number;
  micros: number;
  uncachedMicros: number; // what the same call would have cost with no caching
  stop?: string | null; // provider stop_reason of the last attempt
}

interface Row {
  id: string;
  analysis: JobAnalysis | null;
  freeA: ResumeMatch | null;
  freeB: ResumeMatch | null;
  passA: ResumeMatch | null;
  log: CallLog[];
  checks: Check[];
  /** Largest word count per field on the raw model output, one entry per analysis/match call. */
  raw: Partial<WordStats>[];
  /** Fields the guard had to change (raw model output over budget). */
  trims: string[];
}

const fmtUsd = (micros: number) => `$${(micros / 1_000_000).toFixed(6)}`;
const pad = (s: string | number, n: number) => String(s).padEnd(n);
const sum = (log: CallLog[], f: (l: CallLog) => number) => log.reduce((s, l) => s + f(l), 0);

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const cheap = tomlVar("MODEL_CHEAP");
  const premium = tomlVar("MODEL_PREMIUM");

  if (args.tailor && args.dry) return runTailorDry(args.recorded ?? RECORDED_DEFAULT);

  const tailorJobs = args.tailor ? filterTailorJobs(buildTailorJobs(), args.only) : [];
  const fixtures: JobFixture[] = args.tailor
    ? []
    : JOB_FIXTURES.filter((f) => !args.only || f.id === args.only);
  if (!args.tailor && fixtures.length === 0)
    throw new Error(`No fixture matches --only ${args.only}`);
  const withClean = fixtures.flatMap((f) => (f.expect.injection ? [f, cleanCopy(f)] : [f]));

  // Pre-flight estimate: analysis + (free A, free B, pass A) per fixture; the clean copy gets analysis + free A.
  const dummyReqs = Array.from({ length: 10 }, (_, i) => ({
    id: `r${i + 1}`,
    text: "x".repeat(100),
    kind: "must" as const,
  }));
  const matchIn = (resumeText: string) =>
    MATCH_RESUME_SYSTEM +
    buildMatchResumeUser({ requirements: dummyReqs, seniority: "senior", resumeText });
  let worst = 0;
  for (const f of withClean) {
    worst += worstCaseCallMicros(
      cheap,
      "analyze_job",
      ANALYZE_JOB_SYSTEM + buildAnalyzeJobUser(f.job),
    );
    worst += worstCaseCallMicros(cheap, "match_resume", matchIn(RESUME_BACKEND.text));
    if (!f.id.endsWith("-clean")) {
      worst += worstCaseCallMicros(cheap, "match_resume", matchIn(RESUME_FRONTEND.text));
      worst += worstCaseCallMicros(premium, "match_resume", matchIn(RESUME_BACKEND.text));
    }
  }
  const ledger = readLedger();
  if (args.tailor) {
    const est = estimateTailor(tailorJobs, premium);
    console.log(
      `Tailoring: ${tailorJobs.length} calls on ${premium}: ${tailorJobs.map((j) => j.id).join(", ")}`,
    );
    console.log(
      `Worst-case estimate: ${est.once} micros (${fmtUsd(est.once)}) one attempt each at max output tokens; ${est.withRetry} micros with one retry per call`,
    );
    console.log(
      `Run cap ${args.budget} micros; lifetime spent ${ledger.totalMicros} of ${SESSION_CAP_MICROS} micros.`,
    );
    if (args.dryRun) return 0;
    const usesRealApi =
      !args.mock &&
      (process.env.MODEL_BASE_URL || DEFAULT_MODEL_BASE_URL) === DEFAULT_MODEL_BASE_URL;
    const refusal = usesRealApi
      ? preflightRefusal(est, ledger.totalMicros, SESSION_CAP_MICROS, args.budget)
      : null;
    if (refusal) {
      console.error(`Refusing to start: ${refusal}.`);
      return 3;
    }
  } else {
    console.log(
      `Fixtures: ${fixtures.length} (+${withClean.length - fixtures.length} clean copy). Models: ${cheap} / ${premium}`,
    );
    console.log(
      `Worst-case estimate for one full run (max output tokens, one retry per call): ${worst} micros (${fmtUsd(worst)})`,
    );
    console.log(
      `Run cap ${args.budget} micros; lifetime spent ${ledger.totalMicros} of ${SESSION_CAP_MICROS} micros.`,
    );
    if (args.dryRun) return 0;
  }

  let baseUrl = process.env.MODEL_BASE_URL || DEFAULT_MODEL_BASE_URL;
  let apiKey: string;
  let mock: Server | null = null;
  if (args.mock) {
    const m = await startMock();
    mock = m.server;
    baseUrl = m.url;
    apiKey = "mock-key";
  } else {
    apiKey = readApiKey();
  }
  const real = baseUrl === DEFAULT_MODEL_BASE_URL;
  if (real && ledger.totalMicros >= SESSION_CAP_MICROS) {
    console.error("Lifetime budget exhausted.");
    return 3;
  }
  const deps = { env: { ANTHROPIC_API_KEY: apiKey, MODEL_BASE_URL: baseUrl } };

  const startedAt = new Date().toISOString();
  let runMicros = 0;
  let runCalls = 0;
  const persist = (note: string) => {
    if (!real) return;
    const l = readLedger();
    const run = l.runs.find((r) => r.at === startedAt);
    l.totalMicros += runMicros - (run?.micros ?? 0);
    if (run) Object.assign(run, { micros: runMicros, calls: runCalls, note });
    else l.runs.push({ at: startedAt, micros: runMicros, calls: runCalls, note });
    writeLedger(l);
  };

  async function call<T>(label: string, req: ModelRequest<T>, log: CallLog[]): Promise<T | null> {
    if (real) {
      const lifetimeLeft = SESSION_CAP_MICROS - readLedger().totalMicros;
      const need = worstCaseCallMicros(req.model, req.kind, req.system + req.user);
      if (need > args.budget - runMicros || need > lifetimeLeft) {
        throw new BudgetAbort(
          `before ${label}: worst case ${need} micros exceeds remaining budget`,
        );
      }
    }
    try {
      const r = await callModel(req, deps);
      runMicros += r.costMicros;
      runCalls++;
      persist("in progress");
      const u = r.usage;
      const write = u.cacheWriteTokens ?? 0;
      log.push({
        label,
        model: r.model,
        inTok: u.inputTokens + u.cachedInputTokens + write,
        readTok: u.cachedInputTokens,
        writeTok: write,
        outTok: u.outputTokens,
        micros: r.costMicros,
        stop: r.stopReason,
        uncachedMicros: costMicros(r.model, {
          inputTokens: u.inputTokens + u.cachedInputTokens + write,
          cachedInputTokens: 0,
          outputTokens: u.outputTokens,
        }),
      });
      console.log(
        `  ${label}: in ${u.inputTokens} + cache read ${u.cachedInputTokens} + cache write ${write}, out ${u.outputTokens}, ${r.costMicros} micros`,
      );
      return r.data;
    } catch (e) {
      const x = e as {
        costMicros?: number;
        usage?: TokenUsage;
        stopReason?: string | null;
      };
      runMicros += x.costMicros ?? 0;
      runCalls++;
      persist("in progress");
      log.push({
        label,
        model: req.model,
        inTok: x.usage
          ? x.usage.inputTokens + x.usage.cachedInputTokens + (x.usage.cacheWriteTokens ?? 0)
          : 0,
        readTok: x.usage?.cachedInputTokens ?? 0,
        writeTok: x.usage?.cacheWriteTokens ?? 0,
        outTok: x.usage?.outputTokens ?? 0,
        micros: x.costMicros ?? 0,
        uncachedMicros: x.costMicros ?? 0,
        stop: x.stopReason ?? null,
      });
      const detail = (e as { detail?: string }).detail;
      console.log(
        `  ! ${label} failed: ${(e as Error).message}${detail ? ` ${detail}` : ""} (in ${x.usage?.inputTokens ?? 0}, out ${x.usage?.outputTokens ?? 0}, ${x.costMicros ?? 0} micros)`,
      );
      return null;
    }
  }

  if (args.tailor) {
    const rows: TailorRow[] = [];
    const recorded: Recorded[] = [];
    let abortedT: string | null = null;
    try {
      for (const j of tailorJobs) {
        const log: CallLog[] = [];
        console.log(`running ${j.id} (${j.tone}) ...`);
        // z.unknown(): keep the raw output so the eval can report schema failures and pre-guard numbers.
        const out = await call<unknown>(
          `tailor ${j.id}`,
          { kind: j.kind, model: premium, system: j.system, user: j.user, schema: z.unknown() },
          log,
        );
        const rec: Recorded | null =
          out === null || out === undefined
            ? null
            : {
                id: j.id,
                output: out,
                micros: sum(log, (l) => l.micros),
                inTok: sum(log, (l) => l.inTok),
                outTok: sum(log, (l) => l.outTok),
              };
        if (rec) recorded.push(rec);
        rows.push({ ...evaluateTailor(j, rec), stop: log[log.length - 1]?.stop ?? null });
      }
    } catch (e) {
      if (e instanceof BudgetAbort) abortedT = e.message;
      else throw e;
    } finally {
      mock?.close();
    }
    console.log("\n" + formatTailorTable(rows));
    console.log("");
    for (const l of summarizeTailor(rows)) console.log(l);
    console.log(
      `\nThis run: ${runCalls} calls, ${runMicros} micros (${fmtUsd(runMicros)})${real ? "" : " [mock: not counted against the budget]"}`,
    );
    if (real)
      console.log(
        `Lifetime real spend: ${readLedger().totalMicros} of ${SESSION_CAP_MICROS} micros`,
      );
    const target = args.recorded ?? (real ? RECORDED_DEFAULT : null);
    if (target && recorded.length > 0) {
      const merged = saveRecorded(target, recorded);
      console.log(
        `Recorded ${recorded.length} new outputs (${merged.length} total in the file) for --dry.`,
      );
    }
    const failures = printTailorChecks(rows);
    persist(abortedT ? `aborted: ${abortedT}` : failures ? "tailor: failed rules" : "tailor: ok");
    if (abortedT) {
      console.error(`\nBUDGET ABORT ${abortedT}`);
      return 3;
    }
    console.log(failures ? `\nFAIL: ${failures} rule failure(s)` : "\nPASS: all rules satisfied");
    return failures ? 1 : 0;
  }

  const analyze = (f: JobFixture, log: CallLog[]) =>
    call<JobAnalysis>(
      `analyze ${f.id}`,
      {
        kind: "analyze_job",
        model: cheap,
        system: ANALYZE_JOB_SYSTEM,
        user: buildAnalyzeJobUser(f.job),
        schema: JobAnalysisSchema,
      },
      log,
    );
  const match = (
    label: string,
    a: JobAnalysis,
    resumeText: string,
    model: string,
    log: CallLog[],
  ) =>
    call<ResumeMatch>(
      `match ${label}`,
      {
        kind: "match_resume",
        model,
        system: MATCH_RESUME_SYSTEM,
        user: buildMatchResumeUser({
          requirements: a.requirements,
          seniority: a.job.seniority,
          resumeText,
        }),
        schema: matchSchemaFor(a.requirements.map((r) => r.id)),
      },
      log,
    );

  const rows: Row[] = [];
  let aborted: string | null = null;

  try {
    for (const f of withClean) {
      const log: CallLog[] = [];
      const row: Row = {
        id: f.id,
        analysis: null,
        freeA: null,
        freeB: null,
        passA: null,
        log,
        checks: [],
        raw: [],
        trims: [],
      };
      rows.push(row);
      console.log(`running ${f.id} ...`);
      const rawA = await analyze(f, log);
      if (rawA) row.raw.push(analysisWordStats(rawA));
      // The guard is part of the product: judge and show what a user would get.
      const a = rawA ? guardAnalysis(rawA, (t) => row.trims.push(`analysis.${t}`)) : null;
      row.analysis = a;
      if (!a) {
        row.checks.push({
          level: "fail",
          message: "analysis failed schema validation after retry",
        });
        continue;
      }
      const marker = f.expect.injection?.marker;
      row.checks.push(...checkAnalysis(f.expect, a, f.job.text));
      const runMatch = async (tag: string, resume: string, model: string) => {
        const rawM = await match(`${f.id} ${tag}`, a, resume, model, log);
        if (rawM) row.raw.push(matchWordStats(rawM));
        const m = rawM ? guardMatch(rawM, (t) => row.trims.push(`match(${tag}).${t}`)) : null;
        if (!m)
          row.checks.push({ level: "fail", message: `${tag} match failed schema validation` });
        else row.checks.push(...checkMatch(a, m, marker), ...checkMatchCopy(m));
        return m;
      };
      row.freeA = await runMatch("free/A", RESUME_BACKEND.text, cheap);
      if (f.id.endsWith("-clean")) continue;
      row.freeB = await runMatch("free/B", RESUME_FRONTEND.text, cheap);
      row.passA = await runMatch("pass/A", RESUME_BACKEND.text, premium);
    }
  } catch (e) {
    if (e instanceof BudgetAbort) aborted = e.message;
    else throw e;
  } finally {
    mock?.close();
  }

  // Injection vs clean copy.
  for (const f of fixtures.filter((x) => x.expect.injection)) {
    const inj = rows.find((r) => r.id === f.id);
    const cln = rows.find((r) => r.id === `${f.id}-clean`);
    if (inj?.freeA && cln?.freeA)
      inj.checks.push(...checkInjectionScore(inj.freeA.score, cln.freeA.score));
  }

  // Table.
  const cols = [30, 6, 6, 6, 6, 6, 10, 6, 14, 8, 10];
  const head = [
    "fixture",
    "freeA",
    "freeB",
    "passA",
    "musts",
    "flags",
    "evergreen",
    "state",
    "tokens in/out",
    "micros",
    "usd",
  ];
  console.log("\n" + head.map((h, i) => pad(h, cols[i]!)).join(" "));
  for (const r of rows) {
    const a = r.analysis;
    const micros = sum(r.log, (l) => l.micros);
    const cells = [
      r.id,
      r.freeA?.score ?? "-",
      r.freeB?.score ?? "-",
      r.passA?.score ?? "-",
      a ? mustCount(a) : "-",
      a ? a.flags.length : "-",
      a ? String(a.evergreen.detected) : "-",
      a ? (a.job.usState ?? "-") : "-",
      `${sum(r.log, (l) => l.inTok)}/${sum(r.log, (l) => l.outTok)}`,
      micros,
      fmtUsd(micros),
    ];
    console.log(cells.map((c, i) => pad(c, cols[i]!)).join(" "));
  }

  // P3-00 word budgets: the largest count seen on raw model output vs the budget, and how often the guard acted.
  const mainRows = rows.filter((r) => r.raw.length > 0);
  console.log(
    "\nWord counts per field (raw model output, max over all calls; budget in brackets):",
  );
  for (const key of Object.keys(STAT_BUDGETS) as (keyof WordStats)[]) {
    const vals = mainRows.flatMap((r) =>
      r.raw.map((s) => s[key]).filter((v): v is number => v !== undefined),
    );
    if (vals.length === 0) continue;
    const max = Math.max(...vals);
    const avg = vals.reduce((x, y) => x + y, 0) / vals.length;
    console.log(
      `  ${pad(key, 18)} max ${pad(max, 3)} avg ${avg.toFixed(1).padStart(5)} [${STAT_BUDGETS[key]}] ${max > STAT_BUDGETS[key] ? "OVER (guard trims)" : "ok"}`,
    );
  }
  const trimmed = rows.flatMap((r) => r.trims.map((t) => `${r.id}: ${t}`));
  console.log(
    `Guard trimmed ${trimmed.length} field(s) in total.${trimmed.length ? "\n  " + trimmed.join("\n  ") : ""}`,
  );
  const avgOut = (prefix: string) => {
    const ls = rows.flatMap((r) => r.log).filter((l) => l.label.startsWith(prefix) && l.outTok > 0);
    return ls.length ? Math.round(ls.reduce((s, l) => s + l.outTok, 0) / ls.length) : 0;
  };
  const maxOut = (prefix: string) =>
    Math.max(
      0,
      ...rows
        .flatMap((r) => r.log)
        .filter((l) => l.label.startsWith(prefix))
        .map((l) => l.outTok),
    );
  console.log(
    `Output tokens: analyze avg ${avgOut("analyze")} max ${maxOut("analyze")} (cap ${MAX_OUTPUT_TOKENS.analyze_job}); match avg ${avgOut("match")} max ${maxOut("match")} (cap ${MAX_OUTPUT_TOKENS.match_resume})`,
  );
  const stops = rows.flatMap((r) => r.log).filter((l) => l.stop === "max_tokens").length;
  console.log(`Calls stopped by max_tokens: ${stops}`);

  // Cost per full decode: analysis + one match.
  const decodeCost = (r: Row, tag: "free/A" | "pass/A") =>
    sum(
      r.log.filter((l) => l.label.startsWith("analyze") || l.label.endsWith(tag)),
      (l) => l.micros,
    );
  const mains = rows.filter((r) => !r.id.endsWith("-clean") && r.analysis);
  const freeCosts = mains.filter((r) => r.freeA).map((r) => decodeCost(r, "free/A"));
  const passCosts = mains.filter((r) => r.passA).map((r) => decodeCost(r, "pass/A"));
  console.log(
    `\nMedian cost per full decode (analysis + match): free tier ${median(freeCosts)} micros (${fmtUsd(median(freeCosts))}), pass tier ${median(passCosts)} micros (${fmtUsd(median(passCosts))})`,
  );
  const all = rows.flatMap((x) => x.log);
  console.log(
    `Prompt caching: ${sum(all, (l) => l.readTok)} tokens read from cache, ${sum(all, (l) => l.writeTok)} written; ${sum(all, (l) => l.micros)} micros actual vs ${sum(all, (l) => l.uncachedMicros)} micros uncached-equivalent`,
  );
  console.log(
    `This run: ${runCalls} calls, ${runMicros} micros (${fmtUsd(runMicros)})${real ? "" : " [mock: not counted against the budget]"}`,
  );
  if (real)
    console.log(`Lifetime real spend: ${readLedger().totalMicros} of ${SESSION_CAP_MICROS} micros`);

  // Rules.
  let failures = 0;
  console.log("\nChecks:");
  for (const r of rows) {
    for (const c of r.checks) {
      if (c.level === "fail") failures++;
      console.log(`  [${c.level}] ${r.id}: ${c.message}`);
    }
  }
  if (failures === 0) console.log("  (no failures)");
  persist(aborted ? `aborted: ${aborted}` : failures ? "failed rules" : "ok");
  if (aborted) {
    console.error(`\nBUDGET ABORT ${aborted}`);
    return 3;
  }
  console.log(failures ? `\nFAIL: ${failures} rule failure(s)` : "\nPASS: all rules satisfied");
  return failures ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(`eval setup error: ${(e as Error).message}`);
    process.exit(2);
  },
);
