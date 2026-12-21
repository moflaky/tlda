import type { Env } from "../env";
import { now } from "../lib/clock";
import { buildFitIndex } from "./fit";
import { purge } from "./purge";
import { report } from "./report";
import { rollup } from "./rollup";

/**
 * The one daily cron (`30 0 * * *`): rollup for the previous UTC day, then the stack-fit index, then purge, then the crawl-health
 * report, one after the other. Each step is isolated: a failure is logged (error name only) and the next
 * step still runs, so a bad rollup never stops the report that would tell Matthew about it.
 */
export async function runDaily(
  env: Env,
  opts: { at?: Date; fetch?: typeof fetch } = {},
): Promise<{ rollup: boolean; fit: boolean; purge: boolean; report: boolean }> {
  const at = opts.at ?? now();
  const step = async (name: string, fn: () => Promise<unknown>): Promise<boolean> => {
    try {
      await fn();
      return true;
    } catch (e) {
      console.error(`daily ${name} failed`, (e as Error)?.name);
      return false;
    }
  };
  return {
    rollup: await step("rollup", () => rollup(env, at)),
    fit: await step("fit", () => buildFitIndex(env)),
    purge: await step("purge", () => purge(env, at)),
    report: await step("report", () => report(env, { at, fetch: opts.fetch })),
  };
}
