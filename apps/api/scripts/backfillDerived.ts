/**
 * `pnpm --filter api backfill:derived`: set role/city/state on postings written before migration 0004.
 * LOCAL D1 only (miniflare state under apps/api/.wrangler). Run `pnpm --filter api db:migrate` first.
 * The remote database is migrated and backfilled with Matthew in I4, not from here.
 */
import { getPlatformProxy } from "wrangler";
import { backfillDerived } from "../src/lib/derive";

const { env, dispose } = await getPlatformProxy<{ DB: D1Database }>({
  configPath: new URL("../wrangler.toml", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
});
try {
  const n = await backfillDerived(env.DB);
  console.log(`backfilled role/city/state on ${n} postings (local D1)`);
} finally {
  await dispose();
}
