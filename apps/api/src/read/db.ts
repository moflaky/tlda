/** A per-request D1 reader that adds up `rows_read`, so every endpoint's cost is visible (x-d1-rows-read). */
export interface Reader {
  rows: number;
  all<T>(sql: string, ...params: unknown[]): Promise<T[]>;
  first<T>(sql: string, ...params: unknown[]): Promise<T | null>;
}

export function reader(db: D1Database): Reader {
  const r: Reader = {
    rows: 0,
    async all<T>(sql: string, ...params: unknown[]) {
      const res = await db
        .prepare(sql)
        .bind(...params)
        .all<T>();
      r.rows += (res.meta as { rows_read?: number } | undefined)?.rows_read ?? 0;
      return res.results;
    },
    async first<T>(sql: string, ...params: unknown[]) {
      return (await r.all<T>(sql, ...params))[0] ?? null;
    },
  };
  return r;
}
