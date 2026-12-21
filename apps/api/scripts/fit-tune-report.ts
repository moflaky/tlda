/**
 * `pnpm --filter api exec tsx scripts/fit-tune-report.ts [dir]`
 * Runs extractSkills over the tune set (default scripts/.fit-labels/tune/) and prints each posting's
 * result for review by hand. Reads only the tune folder. Never point it at the holdout or labels.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { extractSkills } from "@tlda/shared";

const here = dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2] ?? join(here, ".fit-labels", "tune");
if (/holdout/i.test(dir)) throw new Error("refusing to read the holdout folder");

let withSkills = 0;
let withYears = 0;
let total = 0;
for (const file of readdirSync(dir).filter((f) => f.endsWith(".json") && !f.startsWith("labels"))) {
  const posting = JSON.parse(readFileSync(join(dir, file), "utf8")) as {
    id: number;
    title: string;
    text: string;
  };
  const r = extractSkills(posting.text, posting.title);
  total++;
  if (r.required.length + r.one_of.length + r.nice.length > 0) withSkills++;
  if (r.years !== null) withYears++;
  console.log(`\n${file}  ${posting.title}`);
  console.log(`  required: ${r.required.join(", ") || "-"}`);
  console.log(`  one_of:   ${r.one_of.map((g) => `[${g.join("|")}]`).join(" ") || "-"}`);
  console.log(`  nice:     ${r.nice.join(", ") || "-"}`);
  console.log(`  years:    ${r.years ?? "-"}`);
}
console.log(`\n${total} postings, ${withSkills} with skills, ${withYears} with years`);
