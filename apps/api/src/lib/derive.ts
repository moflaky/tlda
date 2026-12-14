import { normalizeLocation, roleFamily, type RoleFamily } from "@tlda/shared";

export interface Derived {
  role: RoleFamily;
  city: string | null;
  state: string | null;
}

/** The derived posting columns from the stored title_norm and location_raw: the same rules the crawler applies. */
export function deriveFields(titleNorm: string, locationRaw: string | null): Derived {
  const loc = locationRaw ? normalizeLocation(locationRaw) : null;
  return { role: roleFamily(titleNorm), city: loc?.city ?? null, state: loc?.state ?? null };
}

const UPDATE_SQL = `UPDATE postings SET role = j.role, city = j.city, state = j.state
FROM (SELECT json_extract(value, '$.id') AS id, json_extract(value, '$.role') AS role,
             json_extract(value, '$.city') AS city, json_extract(value, '$.state') AS state
      FROM json_each(?1)) AS j
WHERE postings.id = j.id`;

/**
 * Fill role/city/state for rows written before migration 0004 (role IS NULL). The rules run in JS, not SQL.
 * Resumable and idempotent: each batch is one UPDATE, and finished rows no longer match. Returns rows updated.
 */
export async function backfillDerived(db: D1Database, batchSize = 500): Promise<number> {
  let total = 0;
  for (;;) {
    const { results } = await db
      .prepare(
        "SELECT id, title_norm, location_raw FROM postings WHERE role IS NULL ORDER BY id LIMIT ?1",
      )
      .bind(batchSize)
      .all<{ id: number; title_norm: string; location_raw: string | null }>();
    if (results.length === 0) return total;
    const rows = results.map((r) => ({ id: r.id, ...deriveFields(r.title_norm, r.location_raw) }));
    await db.prepare(UPDATE_SQL).bind(JSON.stringify(rows)).run();
    total += rows.length;
  }
}
