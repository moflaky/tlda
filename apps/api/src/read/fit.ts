/**
 * Stack-fit index routes (R5). The nightly build stores each part as the exact JSON string it serves
 * (`fit_index_parts.json`), so these routes return that string untouched: the Worker never parses or re-encodes
 * an index part. A cold request reads two D1 rows: the rollup version (memoized) and the part itself.
 */
import type { Context, Hono } from "hono";
import type { AppBindings } from "../env";
import { HttpError } from "../lib/errors";
import { makeCached, TTL_ROLLUP, type ReadDeps } from "./cache";

const PART_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

async function stored(c: Context<AppBindings>, name: string): Promise<Response> {
  const row = await c.var.reader.first<{ json: string }>(
    "SELECT json FROM fit_index_parts WHERE name = ?1",
    name,
  );
  if (!row) throw new HttpError("not_found", "The fit index has not been built yet", 404);
  return new Response(row.json, { headers: { "content-type": "application/json; charset=UTF-8" } });
}

export function registerFitRoutes(app: Hono<AppBindings>, deps: ReadDeps = {}): void {
  const cached = makeCached(deps);

  app.get("/v1/fit/index", cached(TTL_ROLLUP), (c) => stored(c, "manifest"));

  app.get("/v1/fit/index/:part", cached(TTL_ROLLUP), (c) => {
    const name = c.req.param("part");
    // "manifest" is the manifest's row, not a part.
    if (name === "manifest" || name.length > 40 || !PART_NAME.test(name))
      throw new HttpError("not_found", "No such index part", 404);
    return stored(c, name);
  });
}
