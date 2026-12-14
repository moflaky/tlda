import type { Env } from "../env";
import { setClock, setClockOffset } from "./clock";

const DAY_MS = 86_400_000;

/**
 * Dev/e2e only: fake the Worker's clock from a var in .dev.vars (or `wrangler dev --var`).
 *   FAKE_NOW=2026-12-14T09:00:00Z   freeze time at that instant
 *   CLOCK_OFFSET_DAYS=7             real time + 7 days (fractions and negatives allowed)
 * Both are ignored unless ALLOW_DEV_CLOCK === "true", and it is never set in wrangler.toml, so a
 * deployed Worker can never fake its clock. Absent or malformed values leave the clock untouched.
 * Returns true when it changed the clock.
 */
export function applyDevClock(
  env: Partial<Pick<Env, "ALLOW_DEV_CLOCK" | "FAKE_NOW" | "CLOCK_OFFSET_DAYS">> | undefined,
) {
  if (env?.ALLOW_DEV_CLOCK !== "true") return false;
  if (env.FAKE_NOW) {
    if (Number.isNaN(Date.parse(env.FAKE_NOW))) return false;
    setClock(env.FAKE_NOW);
    return true;
  }
  if (env.CLOCK_OFFSET_DAYS) {
    const days = Number(env.CLOCK_OFFSET_DAYS);
    if (!Number.isFinite(days)) return false;
    setClockOffset(days * DAY_MS);
    return true;
  }
  return false;
}
