/**
 * THROWAWAY spike (SF-01): `pnpm --filter api exec tsx scripts/tagBench.ts`
 * CPU cost of a tag round, from the recorded fixtures only (no network). Node on a laptop, a proxy for
 * Workers CPU, not the same thing. A round = re-read and parse the whole board list (the existing cost, via
 * the real fetchBoardList) + tag N descriptions with a stand-in tagger (lowercase + 100 regexes).
 * The Ashby fixture has no descriptions (trimmed), so Lever descriptions are injected into it before parsing.
 */
import { readFileSync } from "node:fs";
import { fetchBoardList, fetchGreenhouseDetail } from "../src/crawl/ats";
import { htmlToText } from "../src/crawl/compensation";

const dir = new URL("../test/fixtures/boards/", import.meta.url);
const read = (n: string) => readFileSync(new URL(n, dir), "utf8");
const ms = () => performance.now();

// Stand-in vocabulary: 100 word-bounded regexes.
const words =
  "python java go rust typescript javascript react vue angular node django flask rails ruby php swift kotlin scala sql postgres mysql mongodb redis kafka spark hadoop aws gcp azure docker kubernetes terraform ansible jenkins git linux graphql rest grpc llm pytorch tensorflow pandas numpy snowflake dbt airflow tableau figma sketch jira agile scrum devops sre ci cd c++ c# dotnet elixir erlang haskell ocaml lua perl bash powershell android ios flutter nextjs svelte tailwind webpack vite jest cypress playwright selenium oauth saml sso rabbitmq nats elasticsearch solr cassandra dynamodb bigquery redshift databricks looker prometheus grafana datadog splunk nginx envoy istio helm argo".split(
    " ",
  );
const re = words
  .slice(0, 100)
  .map((w) => new RegExp(`(?<![a-z0-9])${w.replace(/[+#.]/g, "\\$&")}(?![a-z0-9])`, "i"));
if (re.length !== 100) throw new Error(`need 100 regexes, got ${re.length}`);
let sink = 0;
function tag(text: string): number {
  const t = text.toLowerCase();
  let n = 0;
  for (const r of re) if (r.test(t)) n++;
  sink += n;
  return n;
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
function time(fn: () => void, reps = 15): { med: number; max: number } {
  for (let i = 0; i < 3; i++) fn(); // warm the JIT first
  const xs: number[] = [];
  for (let i = 0; i < reps; i++) {
    const a = ms();
    fn();
    xs.push(ms() - a);
  }
  return { med: median(xs), max: Math.max(...xs) };
}

const fakeFetch = (body: string) => async () => new Response(body, { status: 200 });
async function parseList(provider: "lever" | "ashby", body: string): Promise<void> {
  const r = await fetchBoardList(
    { provider, token: "x" },
    { fetch: fakeFetch(body), maxBytes: 1e9, maxJobs: 5000, chunkJobs: 250 },
  );
  if (r.status !== "ok") throw new Error(`parse failed: ${r.status}`);
}

type Obj = Record<string, unknown>;
/** Clone entries until the board has `n` postings, each with a fresh id. */
function scale(items: Obj[], n: number): Obj[] {
  const out: Obj[] = [];
  for (let i = 0; i < n; i++) {
    const base = items[i % items.length]!;
    out.push({ ...base, id: `${String(base.id)}-c${i}` });
  }
  return out;
}

const lever = JSON.parse(read("lever-palantir.json")) as Obj[];
const ashby = JSON.parse(read("ashby-ramp.json")) as { jobs: Obj[] };
const leverText = (j: Obj): string =>
  [
    j.descriptionPlain,
    j.additionalPlain,
    ...((j.lists as { text?: string; content?: string }[] | undefined) ?? []).map(
      (l) => `${l.text} ${l.content}`,
    ),
  ]
    .filter((x) => typeof x === "string")
    .join("\n");
const descPool = lever.map(leverText);
ashby.jobs.forEach((j, i) => (j.descriptionPlain = descPool[i % descPool.length]));
const meanText = Math.round(descPool.reduce((a, s) => a + s.length, 0) / descPool.length);
console.log(
  `fixtures: lever-palantir ${lever.length} postings, mean text ${meanText} chars; ashby-ramp ${ashby.jobs.length} postings (descriptions injected)`,
);

const rows: string[] = [];
const sizes = [10, 25, 50];
const makers: [string, "lever" | "ashby", (n: number) => string][] = [
  ["lever", "lever", (n) => JSON.stringify(scale(lever, n))],
  ["ashby", "ashby", (n) => JSON.stringify({ apiVersion: "1", jobs: scale(ashby.jobs, n) })],
];
for (const [name, provider, mk] of makers) {
  for (const boardN of [40, 200, 500]) {
    const body = mk(boardN);
    const parsed = JSON.parse(body) as Obj[] | { jobs: Obj[] };
    const arr = Array.isArray(parsed) ? parsed : parsed.jobs;
    const texts = arr.map((j) =>
      provider === "lever" ? leverText(j) : String(j.descriptionPlain),
    );
    const parseXs: number[] = [];
    for (let i = 0; i < 18; i++) {
      const a = ms();
      await parseList(provider, body);
      if (i >= 3) parseXs.push(ms() - a);
    }
    const parseMed = median(parseXs);
    for (const n of sizes) {
      const t = time(() => {
        for (let i = 0; i < n; i++) tag(texts[i % texts.length]!);
      });
      rows.push(
        `${name} | ${boardN} postings, ${(body.length / 1e6).toFixed(2)} MB | N=${n} | parse ${parseMed.toFixed(1)} | tag ${t.med.toFixed(1)} (max ${t.max.toFixed(1)}) | round ${(parseMed + t.med).toFixed(1)}`,
      );
    }
  }
}

// Greenhouse: list parse once, then N detail responses: JSON.parse + pay parse + htmlToText + tag each.
const ghList = read("greenhouse-airbnb.json");
const ghDetails = Object.values(JSON.parse(read("greenhouse-airbnb-details.json")) as Obj);
const ghBodies = ghDetails.map((d) => JSON.stringify(d));
const ghDetailMs: number[] = [];
for (let rep = 0; rep < 12; rep++) {
  const a = ms();
  for (const b of ghBodies) {
    await fetchGreenhouseDetail("airbnb", "1", { fetch: fakeFetch(b) }); // the pay call's own parse
    tag(htmlToText((JSON.parse(b) as { content: string }).content));
  }
  if (rep >= 2) ghDetailMs.push((ms() - a) / ghBodies.length);
}
const perDetail = median(ghDetailMs);
const ghListXs: number[] = [];
for (let i = 0; i < 12; i++) {
  const a = ms();
  const r = await fetchBoardList(
    { provider: "greenhouse", token: "x" },
    { fetch: fakeFetch(ghList), chunkJobs: 250 },
  );
  if (r.status !== "ok") throw new Error("gh list");
  if (i >= 2) ghListXs.push(ms() - a);
}
const ghParse = median(ghListXs);
for (const n of sizes)
  rows.push(
    `greenhouse | airbnb list ${ghList.length} chars | N=${n} | parse ${ghParse.toFixed(1)} | details+tag ${(perDetail * n).toFixed(1)} (${perDetail.toFixed(2)} ms each, incl. pay parse) | round ${(ghParse + perDetail * n).toFixed(1)}`,
  );

console.log("provider | board | postings per round | list parse ms | tagging ms | round ms");
for (const r of rows) console.log(r);
console.log(`(sink ${sink})`);
