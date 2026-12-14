/**
 * One-time recorder for test fixtures: `pnpm --filter api fixtures:record`. LIVE, manual, never in CI.
 * Fetches 2 public boards per ATS (one request each, 1 s apart, generic User-Agent), trims each to at most
 * 40 jobs (keeping jobs that carry pay first, dropping HTML bodies) and writes JSON under
 * test/fixtures/boards/. Greenhouse also gets a handful of single-job detail responses (pay_transparency).
 * Tests read these files and never touch the network.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CRAWL } from "@tlda/shared";

type Obj = Record<string, unknown>;
const OUT = new URL("../test/fixtures/boards/", import.meta.url);
const MAX_JOBS = 40;
const DETAILS = 8;

const BOARDS = [
  { ats: "greenhouse", token: "stripe" },
  { ats: "greenhouse", token: "airbnb" },
  { ats: "lever", token: "palantir" },
  { ats: "lever", token: "outreach" },
  { ats: "ashby", token: "ramp" },
  { ats: "ashby", token: "notion" },
] as const;

const URLS = {
  greenhouse: (t: string) => `https://boards-api.greenhouse.io/v1/boards/${t}/jobs`,
  lever: (t: string) => `https://api.lever.co/v0/postings/${t}?mode=json`,
  ashby: (t: string) =>
    `https://api.ashbyhq.com/posting-api/job-board/${t}?includeCompensation=true`,
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const get = async (url: string): Promise<unknown> => {
  const res = await fetch(url, {
    headers: { "user-agent": CRAWL.userAgent, accept: "application/json" },
    signal: AbortSignal.timeout(CRAWL.fetchTimeoutMs),
  });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
};
const pick = (o: Obj, keys: string[]): Obj => {
  const out: Obj = {};
  for (const k of keys) if (k in o) out[k] = o[k];
  return out;
};
/** Jobs with pay first (up to 10), then the rest in their original order. */
function trim<T>(jobs: T[], hasPay: (j: T) => boolean): T[] {
  const paid = jobs.filter(hasPay).slice(0, 10);
  const rest = jobs.filter((j) => !paid.includes(j));
  return [...paid, ...rest].slice(0, MAX_JOBS);
}
const written: string[] = [];
const write = (name: string, data: unknown) => {
  writeFileSync(new URL(name, OUT), JSON.stringify(data, null, 1) + "\n", "utf8");
  written.push(fileURLToPath(new URL(name, OUT)));
  console.log("wrote", name);
};

async function main() {
  mkdirSync(OUT, { recursive: true });
  const only = process.argv.slice(2); // optional: tokens to (re)record, e.g. `spotify notion`
  for (const b of BOARDS) {
    if (only.length && !only.includes(b.token)) continue;
    const body = (await get(URLS[b.ats](b.token))) as unknown;
    if (b.ats === "greenhouse") {
      const jobs = ((body as Obj).jobs as Obj[]).map((j) =>
        pick(j, [
          "id",
          "internal_job_id",
          "title",
          "updated_at",
          "first_published",
          "requisition_id",
          "location",
          "absolute_url",
          "language",
          "metadata",
          "company_name",
        ]),
      );
      const kept = jobs.slice(0, MAX_JOBS);
      write(`greenhouse-${b.token}.json`, { jobs: kept, meta: { total: kept.length } });
      const details: Obj = {};
      for (const j of kept.slice(0, DETAILS)) {
        await sleep(1000);
        try {
          const d = (await get(
            `https://boards-api.greenhouse.io/v1/boards/${b.token}/jobs/${String(j.id)}?pay_transparency=true`,
          )) as Obj;
          details[String(j.id)] = pick(d, ["id", "title", "pay_input_ranges", "content"]);
        } catch (e) {
          console.warn("detail skipped", (e as Error).message);
        }
      }
      write(`greenhouse-${b.token}-details.json`, details);
    } else if (b.ats === "lever") {
      const jobs = (body as Obj[]).map((j) => {
        const o = pick(j, [
          "id",
          "text",
          "categories",
          "createdAt",
          "hostedUrl",
          "applyUrl",
          "workplaceType",
          "country",
          "salaryRange",
          "salaryDescriptionPlain",
          "descriptionPlain",
          "additionalPlain",
        ]);
        if (typeof o.descriptionPlain === "string")
          o.descriptionPlain = o.descriptionPlain.slice(0, 2000);
        return o;
      });
      write(
        `lever-${b.token}.json`,
        trim(jobs, (j) => !!j.salaryRange || /\$\s?\d/.test(String(j.additionalPlain ?? ""))),
      );
    } else {
      const jobs = ((body as Obj).jobs as Obj[]).map((j) =>
        pick(j, [
          "id",
          "title",
          "department",
          "team",
          "employmentType",
          "location",
          "secondaryLocations",
          "isRemote",
          "workplaceType",
          "publishedAt",
          "isListed",
          "jobUrl",
          "applyUrl",
          "compensation",
        ]),
      );
      write(`ashby-${b.token}.json`, {
        apiVersion: (body as Obj).apiVersion ?? "1",
        jobs: trim(jobs, (j) => !!j.compensation),
      });
    }
    await sleep(1000);
  }
  // The repo checks formatting with prettier; format what was written so no manual step is needed.
  if (written.length) {
    spawnSync("pnpm", ["exec", "prettier", "--write", ...written.map((f) => `"${f}"`)], {
      stdio: "inherit",
      shell: true,
    });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
