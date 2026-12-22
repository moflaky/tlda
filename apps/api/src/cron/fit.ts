/**
 * Nightly stack-fit index (R5). The parts are built and compared entirely inside D1: one `INSERT ... SELECT` per
 * part builds the JSON with json_object / json_group_array and upserts it only when it differs from the stored
 * row, so the Worker never holds an index part in memory and an unchanged part writes nothing.
 *
 * - Entries: open postings with `skills` set and a role that `isTaggedRole` accepts.
 * - Parts: remote and not remote apart, each under FIT_PART_MAX_BYTES. A group over the limit is split by role
 *   (first-fit packing); one role still over the limit is split by `id % k`.
 * - Names: `remote-1`, `remote-2`, ... and `onsite-1`, ... in order of size. The manifest row is named `manifest`.
 * - `fc` is `postings.baseline`: the crawler marks a posting baseline when it was first seen on its board's first
 *   successful crawl (such a posting writes no `opened` event).
 */
import {
  FIT_INDEX_MODE,
  FIT_PART_MAX_BYTES,
  ROLE_FAMILIES,
  isTaggedRole,
  remoteCountry,
  type FitIndexManifest,
} from "@tlda/shared";
import type { Env } from "../env";
import { now } from "../lib/clock";

const MANIFEST = "manifest";
const MANIFEST_VERSION = 1;
/** Bump when `remoteCountry` changes: the cached classifications are then rebuilt. */
const COUNTRY_RULES = "2";
/** Entries are measured with a placeholder company position and repost count; keep this much room for the difference. */
const SIZE_MARGIN = 0.97;
/** SQLite binds at most this many values in one statement (D1 allows 100). */
const INSERT_CHUNK = 30;

const TAGGED = ROLE_FAMILIES.filter((r) => isTaggedRole(r));
const ROLE_SQL = `(${TAGGED.map((r) => `'${r}'`).join(", ")})`;

/** One group of entries the planner packs: all tagged postings of one role, remote or not. */
export interface FitGroup {
  remote: boolean;
  role: string;
  count: number;
  bytes: number;
}

/** One slice of a role: the postings whose `id % k = j`. `k = 1` is the whole role. */
export interface FitSlice {
  role: string;
  k: number;
  j: number;
}

export interface FitPlan {
  name: string;
  remote: boolean;
  slices: FitSlice[];
}

/**
 * Packs groups into parts of at most `budget(remote)` bytes. Largest first into the first part with room; a group
 * larger than a part is cut into `k` slices by id. Pure, so the size rules are tested without a database.
 */
export function planParts(
  groups: readonly FitGroup[],
  budget: (remote: boolean) => number,
): FitPlan[] {
  const plans: FitPlan[] = [];
  for (const remote of [true, false]) {
    const max = Math.max(1, budget(remote));
    const items: { slice: FitSlice; bytes: number }[] = [];
    for (const g of groups.filter((x) => x.remote === remote && x.count > 0)) {
      const k = Math.max(1, Math.ceil(g.bytes / max));
      for (let j = 0; j < k; j++) items.push({ slice: { role: g.role, k, j }, bytes: g.bytes / k });
    }
    items.sort((a, b) => b.bytes - a.bytes || a.slice.role.localeCompare(b.slice.role));
    const bins: { used: number; slices: FitSlice[] }[] = [];
    for (const it of items) {
      // Slices of one role never share a part, or the cut would not shrink it.
      const bin = bins.find(
        (b) => b.used + it.bytes <= max && !b.slices.some((s) => s.role === it.slice.role),
      );
      if (bin) {
        bin.used += it.bytes;
        bin.slices.push(it.slice);
      } else bins.push({ used: it.bytes, slices: [it.slice] });
    }
    bins.forEach((b, i) =>
      plans.push({
        name: `${remote ? "remote" : "onsite"}-${i + 1}`,
        remote,
        slices: b.slices,
      }),
    );
  }
  return plans;
}

/** The posting columns every statement reads, for open, tagged postings of the given roles. `?1` is unused here. */
const ELIGIBLE = `p.closed_at IS NULL AND p.skills IS NOT NULL AND json_valid(p.skills) AND p.role IN ${ROLE_SQL}`;

/** The entry object. `idx` and `rp` are SQL expressions: the company's position in the part and the repost count. */
const entrySql = (idx: string, rp: string): string => `json_object(
  'i', s.id, 't', s.title, 'c', ${idx}, 'u', s.url, 'l', s.location_raw,
  'r', json(CASE WHEN coalesce(s.remote, 0) = 1 THEN 'true' ELSE 'false' END),
  'k', s.country, 's', json(s.skills),
  'p', json(CASE WHEN (s.salary_min IS NOT NULL OR s.salary_max IS NOT NULL)
                  AND s.salary_currency IS NOT NULL AND s.salary_period IS NOT NULL
    THEN json_object('lo', s.salary_min, 'hi', s.salary_max, 'cur', s.salary_currency, 'per', s.salary_period) END),
  'pa', s.posted_at, 'fs', s.first_seen_at, 'rp', ${rp},
  'fc', json(CASE WHEN s.baseline = 1 THEN 'true' ELSE 'false' END))`;

/**
 * Always used as `WITH s AS MATERIALIZED (...)`. Without the keyword SQLite may inline `s` at every reference and scan
 * all of `postings` each time: that made the nightly build read 2.6 M rows instead of 1.0 M (LIMITS.md).
 */
const SELECTED = `SELECT p.id, p.company_id, p.title, p.url, p.location_raw, p.remote, p.skills, p.role,
    p.salary_min, p.salary_max, p.salary_currency, p.salary_period, p.posted_at, p.first_seen_at, p.baseline,
    p.repost_of_id, coalesce(fc.country, 'unstated') AS country
  FROM postings p LEFT JOIN fit_country fc ON fc.location = p.location_raw
  WHERE ${ELIGIBLE}`;

/** Sizes of every (remote, role) group, measured with the same entry expression the parts use. */
const GROUPS_SQL = `WITH s AS MATERIALIZED (${SELECTED})
  SELECT coalesce(s.remote, 0) = 1 AS remote, s.role AS role, COUNT(*) AS count,
         SUM(length(CAST(${entrySql("0", "0")} AS BLOB)) + 1) AS bytes
  FROM s GROUP BY 1, 2`;

/** Bytes of the company list a part could carry: every company that has an entry on that side. */
const COMPANY_BYTES_SQL = `WITH s AS MATERIALIZED (${SELECTED})
  SELECT remote, SUM(length(CAST(json_object('name', c.name, 'slug', c.slug, 'lc', c.last_ok_at) AS BLOB)) + 1) AS bytes
  FROM (SELECT DISTINCT company_id, coalesce(remote, 0) = 1 AS remote FROM s) x JOIN companies c ON c.id = x.company_id
  GROUP BY remote`;

/**
 * Builds one part and upserts it when its JSON differs from the stored row. `?1` is the remote flag (0 or 1),
 * `?2` the slices as JSON, `?3` the part name, `?4` the time. Companies are listed once, in id order; an entry's `c`
 * is its company's position in that list.
 */
const PART_SQL = `WITH s AS MATERIALIZED (${SELECTED}
    AND coalesce(p.remote, 0) = ?1
    AND EXISTS (SELECT 1 FROM json_each(?2) t
      WHERE json_extract(t.value, '$.role') = p.role AND p.id % json_extract(t.value, '$.k') = json_extract(t.value, '$.j'))),
  chain(root, id) AS (
    SELECT id, repost_of_id FROM s WHERE repost_of_id IS NOT NULL
    UNION
    SELECT chain.root, x.repost_of_id FROM chain JOIN postings x ON x.id = chain.id WHERE x.repost_of_id IS NOT NULL),
  rc AS (SELECT root, COUNT(*) AS n FROM chain GROUP BY root),
  cos AS (
    SELECT c.id, c.name, c.slug, c.last_ok_at, ROW_NUMBER() OVER (ORDER BY c.id) - 1 AS idx
    FROM companies c WHERE c.id IN (SELECT company_id FROM s)),
  built AS (
    SELECT json_object(
      'companies', (SELECT json_group_array(json_object('name', name, 'slug', slug, 'lc', last_ok_at))
                    FROM (SELECT * FROM cos ORDER BY idx)),
      'entries', (SELECT json_group_array(json(e)) FROM (
        SELECT ${entrySql("cos.idx", "coalesce(rc.n, 0)")} AS e
        FROM s JOIN cos ON cos.id = s.company_id LEFT JOIN rc ON rc.root = s.id ORDER BY s.id))) AS j,
      (SELECT COUNT(*) FROM s) AS n)
  INSERT INTO fit_index_parts (name, json, bytes, count, built_at)
  SELECT ?3, j, length(CAST(j AS BLOB)), n, ?4 FROM built WHERE n > 0
  ON CONFLICT (name) DO UPDATE SET json = excluded.json, bytes = excluded.bytes, count = excluded.count,
    built_at = excluded.built_at
  WHERE fit_index_parts.json <> excluded.json`;

/** Classifies locations not yet in `fit_country`, and clears the cache first when the rules changed. */
async function refreshCountries(db: D1Database): Promise<void> {
  const rules = await db
    .prepare("SELECT value FROM meta WHERE key = 'fit_country_rules'")
    .first<{ value: string }>();
  if (rules?.value !== COUNTRY_RULES) {
    await db.batch([
      db.prepare("DELETE FROM fit_country"),
      db
        .prepare(
          "INSERT INTO meta (key, value) VALUES ('fit_country_rules', ?1) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        )
        .bind(COUNTRY_RULES),
    ]);
  }
  const { results } = await db
    .prepare(
      `SELECT DISTINCT p.location_raw AS location FROM postings p
       WHERE ${ELIGIBLE} AND p.location_raw IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM fit_country f WHERE f.location = p.location_raw)`,
    )
    .all<{ location: string }>();
  for (let i = 0; i < results.length; i += INSERT_CHUNK) {
    const chunk = results.slice(i, i + INSERT_CHUNK);
    await db.batch(
      chunk.map((r) =>
        db
          .prepare("INSERT OR IGNORE INTO fit_country (location, country) VALUES (?1, ?2)")
          .bind(r.location, remoteCountry(r.location)),
      ),
    );
  }
}

export interface FitBuildResult {
  parts: { name: string; remote: boolean; bytes: number; count: number; changed: boolean }[];
  /** True when any row (a part, the manifest, or a removal) was written. */
  wrote: boolean;
}

/**
 * Builds the index and stores it. Logs the size of each part. Writes a part only when its JSON changed, removes
 * parts that no longer exist, and rewrites the manifest only when a part row changed or went away.
 */
export async function buildFitIndex(
  env: Env,
  opts: { maxBytes?: number } = {},
): Promise<FitBuildResult> {
  const db = env.DB;
  const builtAt = now().toISOString();
  await refreshCountries(db);

  const groups = (
    await db
      .prepare(GROUPS_SQL)
      .all<{ remote: number; role: string; count: number; bytes: number }>()
  ).results.map((g) => ({ ...g, remote: g.remote === 1 }));
  const companyBytes = new Map(
    (await db.prepare(COMPANY_BYTES_SQL).all<{ remote: number; bytes: number }>()).results.map(
      (r) => [r.remote === 1, r.bytes] as const,
    ),
  );
  const plans = planParts(groups, (remote) =>
    Math.floor(
      (opts.maxBytes ?? FIT_PART_MAX_BYTES) * SIZE_MARGIN - (companyBytes.get(remote) ?? 0),
    ),
  );

  let wrote = false;
  const changedNames = new Set<string>();
  for (const plan of plans) {
    const res = await db
      .prepare(PART_SQL)
      .bind(
        plan.remote ? 1 : 0,
        JSON.stringify(plan.slices.map((s) => ({ role: s.role, k: s.k, j: s.j }))),
        plan.name,
        builtAt,
      )
      .run();
    if ((res.meta?.changes ?? 0) > 0) {
      wrote = true;
      changedNames.add(plan.name);
    }
  }

  const stored = (
    await db
      .prepare(
        `SELECT name, bytes, count, built_at FROM fit_index_parts WHERE name <> '${MANIFEST}' ORDER BY name`,
      )
      .all<{ name: string; bytes: number; count: number; built_at: string }>()
  ).results;
  const wanted = new Map(plans.map((p) => [p.name, p]));
  const gone = stored.filter((r) => !wanted.has(r.name));
  if (gone.length) {
    await db.batch(
      gone.map((r) => db.prepare("DELETE FROM fit_index_parts WHERE name = ?1").bind(r.name)),
    );
    wrote = true;
  }
  const kept = stored.filter((r) => wanted.has(r.name));

  const manifest: FitIndexManifest = {
    version: MANIFEST_VERSION,
    // The time the index last changed: derived from the rows, so an unchanged night leaves the manifest as it was.
    builtAt:
      kept
        .map((r) => r.built_at)
        .sort()
        .at(-1) ?? builtAt,
    mode: FIT_INDEX_MODE,
    parts: kept
      .map((r) => ({
        name: r.name,
        remote: wanted.get(r.name)!.remote,
        bytes: r.bytes,
        count: r.count,
      }))
      .sort(
        (a, b) =>
          Number(b.remote) - Number(a.remote) ||
          a.name.localeCompare(b.name, "en", { numeric: true }),
      ),
  };
  const manifestJson = JSON.stringify(manifest);
  const m = await db
    .prepare(
      `INSERT INTO fit_index_parts (name, json, bytes, count, built_at) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT (name) DO UPDATE SET json = excluded.json, bytes = excluded.bytes, count = excluded.count,
         built_at = excluded.built_at WHERE fit_index_parts.json <> excluded.json`,
    )
    .bind(
      MANIFEST,
      manifestJson,
      new TextEncoder().encode(manifestJson).length,
      manifest.parts.length,
      builtAt,
    )
    .run();
  if ((m.meta?.changes ?? 0) > 0) wrote = true;

  const parts = manifest.parts.map((p) => ({ ...p, changed: changedNames.has(p.name) }));
  for (const p of parts) {
    console.log(
      `fit part ${p.name} bytes=${p.bytes} entries=${p.count} ${p.changed ? "written" : "unchanged"}`,
    );
  }
  return { parts, wrote };
}
