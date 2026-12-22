/**
 * `pnpm --filter api exec tsx scripts/fit-score.ts [--labels <path>] [--holdout <dir>] [--misses]`
 * Scores extractSkills against the frozen labels on the 100 held-out postings (spec R11).
 * Aborts if the labels' SHA-256 is not the frozen one. Measures only; never changes a rule.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SKILLS_VERSION, extractSkills } from "@tlda/shared";
import {
  emptyCounts,
  scorePosting,
  summarise,
  verdict,
  type Miss,
  type Tagged,
} from "./fit-score-core";

/** Frozen label sets. Round 1 is spent (used for tuning since SKILLS_VERSION 2); round 2 is the live test. */
export const FROZEN_SHA256: Record<string, string> = {
  round1: "979267ff7a14b45e4d1a128bd6f6f5f86aba8effa3243e1a9b521d08f8fc1401",
  round2: "fd390b26e2a29ebc720cd13d34f271580537c52f72447d6b61bdf3dccee2f8dd",
};
const MAIN = "G:/Coding_Projects/tlda-repo/apps/api/scripts/.fit-labels";

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}

const labelsPath = arg("--labels", `${MAIN}/labels-final.json`);
const holdout = arg("--holdout", `${MAIN}/holdout`);

const raw = readFileSync(labelsPath);
const sha = createHash("sha256").update(raw).digest("hex");
const round = Object.keys(FROZEN_SHA256).find((k) => FROZEN_SHA256[k] === sha);
if (!round) {
  console.error(`labels SHA-256 ${sha} matches no frozen label set. Aborting.`);
  process.exit(1);
}
console.log(`frozen label set: ${round}`);
/** The labels cover the 108 skills of SKILLS_VERSION 2, so only those can be scored. Later ones are left out. */
const labelled = new Set<string>(
  JSON.parse(
    readFileSync(new URL("./fit-labelled-skills.json", import.meta.url), "utf8"),
  ) as string[],
);
const inScope = (t: Tagged): Tagged => ({
  ...t,
  required: t.required.filter((s) => labelled.has(s)),
  one_of: t.one_of.map((g) => g.filter((s) => labelled.has(s))).filter((g) => g.length > 0),
  nice: t.nice.filter((s) => labelled.has(s)),
});
const labels = JSON.parse(raw.toString("utf8")) as (Tagged & { file: string })[];

const pct = (n: number | null) => (n === null ? "n/a" : `${(n * 100).toFixed(1)}%`);
const modes = { full: emptyCounts(), mentions: emptyCounts() };
const misses: Miss[] = [];
for (const label of labels) {
  const p = JSON.parse(readFileSync(join(holdout, label.file), "utf8")) as {
    title: string;
    text: string;
  };
  const got = inScope(extractSkills(p.text, p.title));
  scorePosting(label.file, label, got, "full", modes.full, misses);
  scorePosting(label.file, label, got, "mentions", modes.mentions);
}

console.log(`SKILLS_VERSION ${SKILLS_VERSION}  labels sha256 ${sha}  postings ${labels.length}`);
for (const [name, c] of Object.entries(modes)) {
  const s = summarise(c);
  console.log(
    `\n[${name}] precision ${pct(s.precision)}  recall ${pct(s.recall)}  class ${pct(s.classAccuracy)}  years ${pct(s.yearsAccuracy)}`,
  );
  console.log(
    `  tp ${c.tp}  fp ${c.fp}  fn ${c.fn}  class right ${c.classRight}  years ${c.years.right}/${c.years.of}`,
  );
}
console.log(`\nverdict: ${verdict(summarise(modes.full))}`);
if (process.argv.includes("--misses")) {
  for (const m of misses) console.log(`${m.file}\t${m.kind}\t${m.detail}`);
}
