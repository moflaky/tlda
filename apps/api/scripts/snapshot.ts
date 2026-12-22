/**
 * Saves API answers from the local D1 into the site build, for `src/lib/snapshot.ts` to serve while D1 is over its
 * daily limit. Run after `pnpm --filter site build` and before the deploy: `pnpm --filter api snapshot`.
 * The local D1 must hold a copy of production. The output is in dist, so it is never committed.
 */
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { fileURLToPath } from "node:url";
import type { CompaniesPage, CompanyPostingsPage, Pay } from "@tlda/shared";
import type { Env } from "../src/env";
import { createApp } from "../src/index";
import { ALL_COMPANIES, bundledPath, snapshotPath } from "../src/lib/snapshot";

const DIST = fileURLToPath(new URL("../../site/dist", import.meta.url));
const STATE = fileURLToPath(
  new URL("../.wrangler/state/v3/d1/miniflare-D1DatabaseObject/", import.meta.url),
);
const dbFiles = readdirSync(STATE).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite");
if (dbFiles.length !== 1) throw new Error(`expected one local D1 file, found ${dbFiles.length}`);
/** Read directly, not through the wrangler proxy: 56,000 postings take seconds instead of an hour. */
const sqlite = new DatabaseSync(STATE + dbFiles[0]!, { readOnly: true });
const statement = (sql: string, params: SQLInputValue[] = []) => {
  // D1 binds `?1` by number; node:sqlite does that only from an object.
  const args = (
    /\?\d/.test(sql) && params.length
      ? [Object.fromEntries(params.map((v, i) => [`?${i + 1}`, v]))]
      : params
  ) as SQLInputValue[];
  return {
    bind: (...p: SQLInputValue[]) => statement(sql, p),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...args), success: true, meta: {} }),
  };
};
const env = { DB: { prepare: statement } } as unknown as Env;
const app = createApp({ cache: null, limiter: null });
for (const dir of ["", "/postings", "/company-postings"])
  mkdirSync(`${DIST}/snapshot${dir}`, { recursive: true });

let saved = 0;
let skipped = 0;
async function save<T>(path: string): Promise<T | null> {
  const url = new URL(path, "https://tlda.app");
  const file = snapshotPath(url);
  const res = await app.request(url.pathname + url.search, {}, env);
  if (!file || res.status !== 200) {
    skipped++;
    return null;
  }
  const body = await res.text();
  writeFileSync(DIST + file, body);
  saved++;
  return JSON.parse(body) as T;
}

const manifest = await save<{ parts: { name: string }[] }>("/v1/fit/index");
for (const p of manifest?.parts ?? []) await save(`/v1/fit/index/${p.name}`);
for (const p of ["pulse", "leaderboards", "recent", "companies", "explore"]) await save(`/v1/${p}`);
for (const r of ["true", "false"]) await save(`/v1/explore?remote=${r}`);
const { roles, states } = (await save<Pay>("/v1/pay"))?.options ?? { roles: [], states: [] };
for (const route of ["explore", "pay"]) {
  for (const r of roles) await save(`/v1/${route}?role=${r}`);
  for (const s of states) await save(`/v1/${route}?state=${s}`);
}
for (const r of roles) for (const s of states) await save(`/v1/pay?role=${r}&state=${s}`);
const slugs = await env.DB.prepare("SELECT slug FROM companies WHERE retired_at IS NULL").all<{
  slug: string;
}>();
for (const { slug } of slugs.results) await save(`/v1/companies/${slug}`);

/** Answers that share a file (see `bundledPath`). */
const files = new Map<string, Record<string, unknown>>();
async function bundle<T>(path: string): Promise<T | null> {
  const url = new URL(path, "https://tlda.app");
  const res = await app.request(url.pathname + url.search, {}, env);
  const at = bundledPath(url);
  if (!at || res.status !== 200) {
    skipped++;
    return null;
  }
  const body = await res.json<T>();
  const answers = files.get(at.file) ?? {};
  answers[at.key] = body;
  files.set(at.file, answers);
  saved++;
  return body;
}
const all: CompaniesPage["items"] = [];
for (let cursor: string | null = ""; cursor !== null;) {
  const res = await app.request(
    `/v1/companies${cursor && `?cursor=${encodeURIComponent(cursor)}`}`,
    {},
    env,
  );
  const page = await res.json<CompaniesPage>();
  all.push(...page.items);
  cursor = page.next_cursor;
}
writeFileSync(DIST + ALL_COMPANIES, JSON.stringify(all));

// The lists the company page asks for, every page of each.
for (const { slug } of slugs.results) {
  for (const list of ["open&age=under_year", "open&age=over_year", "closed"]) {
    const path = `/v1/companies/${slug}/postings?status=${list}`;
    let page = await bundle<CompanyPostingsPage>(path);
    while (page?.next_cursor)
      page = await bundle(`${path}&cursor=${encodeURIComponent(page.next_cursor)}`);
  }
}
const ids = await env.DB.prepare("SELECT id FROM postings").all<{ id: number }>();
for (const { id } of ids.results) await bundle(`/v1/postings/${id}`);
for (const [file, answers] of files) writeFileSync(DIST + file, JSON.stringify(answers));

sqlite.close();
console.log(`snapshot: ${saved} saved, ${skipped} skipped`);
if (!manifest) process.exit(1);
